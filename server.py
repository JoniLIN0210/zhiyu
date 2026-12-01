"""植遇 · 后台服务（本地开发和阿里云函数计算共用这一份）
- /api/status    识别服务是否已配置、今天还剩几次
- /api/config    保存 DeepSeek API Key（仅本地模式；公开模式下关闭）
- /api/guess     看图猜名字：返回最多 3 个候选（仅供参考，用户自己确认）
- /api/note      为一次遇见写「遇见笔记」：用户给出名字，照片只用来描写细节
- /api/lookup    按植物名请 DeepSeek 查询
- /api/sync/*    多设备同步：按同步码存取记录和照片（get / put / photo/put / photo/get）

本地运行：python3 server.py [--port 8803]
公开模式（阿里云函数计算 Web 函数）：环境变量 ZHIYU_PUBLIC=1，监听 0.0.0.0:$FC_SERVER_PORT（默认 9000）
  DEEPSEEK_API_KEY   DeepSeek Key（只在云端后台填写）
  ALLOWED_ORIGINS    允许调用接口的网页地址，逗号分隔
  PER_IP_DAILY       每个访客每天可用次数（默认 10；猜名字和写笔记各算 1 次）
  GLOBAL_DAILY       全站每天可用次数（默认 200）
  ZHIYU_OSS_BUCKET / ZHIYU_OSS_ENDPOINT / ZHIYU_OSS_AK_ID / ZHIYU_OSS_AK_SECRET   同步用的 OSS（也可以给函数绑定角色，用临时凭证）
"""
import datetime, json, os, ssl, sys, threading, time, urllib.error, urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
CONF = os.path.join(ROOT, 'config.local.json')
API = 'https://api.deepseek.com/chat/completions'
MODEL = 'deepseek-flash'
CTX = ssl.create_default_context(cafile='/etc/ssl/cert.pem') if os.path.exists('/etc/ssl/cert.pem') else ssl.create_default_context()
PUBLIC = os.environ.get('ZHIYU_PUBLIC') == '1'
ALLOWED = [o.strip().rstrip('/') for o in os.environ.get('ALLOWED_ORIGINS', 'https://jonilin0210.github.io').split(',') if o.strip()]
PER_IP = int(os.environ.get('PER_IP_DAILY', '10'))
GLOBAL = int(os.environ.get('GLOBAL_DAILY', '200'))


class Quota:
    """按北京时间按天计数：每个访客 PER_IP 次，全站 GLOBAL 次。
    计数存在内存里：函数计算只开 1 个实例时有效；实例空闲回收后会清零，
    所以 DeepSeek 账户里只充少量余额，作为最终的硬上限。"""
    def __init__(self):
        self.lock = threading.Lock(); self.day = None; self.ips = {}; self.total = 0

    def _roll(self):
        d = (datetime.datetime.utcnow() + datetime.timedelta(hours=8)).date().isoformat()
        if d != self.day: self.day, self.ips, self.total = d, {}, 0

    def remaining(self, ip):
        with self.lock:
            self._roll()
            return max(0, min(PER_IP - self.ips.get(ip, 0), GLOBAL - self.total))

    def take(self, ip):
        with self.lock:
            self._roll()
            if self.total >= GLOBAL: return 'global'
            if self.ips.get(ip, 0) >= PER_IP: return 'ip'
            self.ips[ip] = self.ips.get(ip, 0) + 1; self.total += 1
            return None

    def refund(self, ip):
        with self.lock:
            if self.ips.get(ip): self.ips[ip] -= 1; self.total = max(0, self.total - 1)


QUOTA = Quota()


def load_conf():
    try:
        return json.load(open(CONF))
    except Exception:
        return {}


def dotenv_key():
    """本地开发时直接读同目录 .env 里的 ZHIYU_DEEPSEEK_KEY（.env 不进 Git，也不会上传到函数计算）。"""
    try:
        for line in open(os.path.join(ROOT, '.env')):
            if line.startswith('ZHIYU_DEEPSEEK_KEY='): return line.split('=', 1)[1].strip()
    except Exception:
        pass
    return ''


def api_key():
    return os.environ.get('DEEPSEEK_API_KEY') or load_conf().get('deepseek_api_key', '') or ('' if PUBLIC else dotenv_key())


def library_lines():
    """从 data.js 里取出 id、中文名、学名，给模型做比对用。"""
    try:
        src = open(os.path.join(ROOT, 'data.js'), encoding='utf-8').read()
        # data.js 里先是 window.PLANTS = [...]; 后面还有 window.QUIZ = [...];，只取植物那一段
        start = src.index('window.PLANTS = ') + len('window.PLANTS = ')
        end = src.index(';\nwindow.QUIZ', start) if ';\nwindow.QUIZ' in src else src.rindex(']') + 1
        arr = json.loads(src[start:end])
        return '\n'.join(f"{p['id']}：{p['cn']} {p['latin']}" for p in arr)
    except Exception:
        return ''


CATS = ['foliage', 'succulent', 'flower', 'tree', 'herb', 'wild', 'water', 'odd']
EXAMPLE = {
    'is_plant': True, 'library_id': 'ginkgo', 'name_cn': '银杏', 'name_latin': 'Ginkgo biloba', 'family_cn': '银杏科',
    'category': 'tree', 'confidence': 'high', 'clues': '扇形叶片、叶脉呈二叉状平行分布，叶片已经变黄。',
    'persona': '……', 'facts': ['……', '……', '……'], 'kin': '……', 'care_tip': '', 'look_alikes': ['鹅掌楸'],
}


_PROMPT = None


def system_prompt():
    global _PROMPT
    if _PROMPT is None: _PROMPT = _build_prompt()
    return _PROMPT


def _build_prompt():
    return f"""你是植物学家，也是会讲故事的科普作者，为植物图鉴 App「植遇」识别用户拍到的植物。请只输出一个 json 对象。

识别规则：
- 只依据照片里能看到的特征判断（叶形、叶序、叶脉、花的结构、树皮、果实等），把关键线索写进 clues。
- 看不清或有多种可能时，confidence 用 medium 或 low，并在 look_alikes 里列出候选（最多 3 个中文名）。
- 照片里没有植物时 is_plant 为 false，clues 写看到了什么，其他字符串字段留空、数组留空。
- 如果和下方图鉴库中的某一条是同一物种（或同属且外观一致），library_id 填它的 id，否则填空字符串。

写作规则：
- 全部用简体中文，语气轻松具体，不用感叹号，不写口号式总结。
- facts 正好 3 条，只写有可靠来源的事实；不确定的数字宁可不写，不编造诗句、研究或数据。
- persona 是植物第一人称的一两句自我介绍，内容要和它真实的习性对得上。
- kin 一句话说它和哪些常见植物同科或同属。care_tip：适合家养就给一句养护建议，否则留空。
- category 从 {CATS} 中选一个，confidence 从 high / medium / low 中选一个。

输出 json 的格式示例：
{json.dumps(EXAMPLE, ensure_ascii=False)}

图鉴库（id：中文名 学名）：
{library_lines()}"""


def identify(image_b64=None, name=None):
    key = api_key()
    if not key:
        return 400, {'error': 'no_key', 'message': '还没有配置 DeepSeek API Key'}
    if name:   # 按名字查询（没有照片）
        user = [{'type': 'text', 'text': f'图鉴里没有找到「{name}」。请根据这个名称介绍这种植物，按要求输出 json。'
                 '没有照片，所以 clues 写一两句它最容易辨认的特征；如果名称有歧义，选最常见的那种，confidence 用 medium，并在 look_alikes 里列出其他可能；'
                 '如果这不是植物，is_plant 为 false。'}]
    else:
        user = [{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + image_b64}},
                {'type': 'text', 'text': '这是我刚拍到的植物，帮我认一认，按要求输出 json。'}]
    body = {
        'model': MODEL,
        'messages': [
            {'role': 'system', 'content': system_prompt()},
            {'role': 'user', 'content': user},
        ],
        'thinking': {'type': 'disabled'},
        'response_format': {'type': 'json_object'},
        'max_tokens': 2000,
    }
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method='POST', headers={
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=90, context=CTX) as r:
            data = json.loads(r.read())
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', 'ignore')[:300]
        msg = {401: 'API Key 无效，请在设置里检查。', 402: 'DeepSeek 账户余额不足。', 429: '请求太频繁，稍后再试。'}.get(
            e.code, f'DeepSeek 返回错误（{e.code}）')
        return 502, {'error': 'upstream', 'status': e.code, 'message': msg, 'detail': detail}
    except Exception as e:
        return 502, {'error': 'network', 'message': '连不上 DeepSeek 服务，检查一下网络。', 'detail': str(e)[:200]}
    choice = data['choices'][0]
    content = (choice['message'].get('content') or '').strip()
    if choice.get('finish_reason') == 'length' or not content:
        return 502, {'error': 'empty', 'message': '识别结果不完整，再试一次。'}
    try:
        result = json.loads(content)
    except Exception:
        return 502, {'error': 'bad_json', 'message': '识别结果格式异常，再试一次。'}
    result['_meta'] = {'model': MODEL, 'seconds': round(time.time() - t0, 1), 'usage': data.get('usage')}
    return 200, result


GUESS_PROMPT = """你帮植物手账 App「植遇」看图猜植物的名字。只输出一个 json 对象，格式：
{"is_plant": true, "candidates": [{"name_cn": "中文名", "name_latin": "学名", "confidence": "high"}], "seen": "一句话描述照片里看到的植物特征"}
规则：
- candidates 按可能性从高到低，最多 3 个；外形相近的品种都列出来，不要只给一个。
- 中文名用国内最通行的叫法，花市俗名和正式名不同时写成「正式名（俗名）」。
- confidence 只能是 high / medium / low，宁可保守。
- 照片里没有植物时 is_plant 为 false，candidates 为空数组，seen 写看到了什么。"""

NOTE_EXAMPLE = {'note': '……', 'name_latin': '……', 'family_cn': '……', 'category': 'tree',
                'facts': ['……', '……', '……'], 'persona': '……', 'kin': '……', 'care_tip': ''}


def note_prompt(full):
    extra = f"""
另外补充这种植物的资料（用户的图鉴里没有它）：name_latin 学名，family_cn 科名，category 从 {CATS} 中选一个，
facts 正好 3 条有可靠来源的事实（不确定的数字宁可不写），persona 是它第一人称的一两句自我介绍，
kin 一句话说它和哪些常见植物同科或同属，care_tip 适合家养就给一句养护建议否则留空。
如果这个名字不是一种植物，note 留空并加上 "is_plant": false。
输出格式示例：{json.dumps(NOTE_EXAMPLE, ensure_ascii=False)}""" if full else """
输出格式：{"note": "……"}"""
    return f"""你是植物杂志「植遇」的编辑，为读者的一次植物遇见写一段「遇见笔记」，印在他自己的手账页上。只输出一个 json 对象。

写 note 的要求：
- 2 到 3 句，70 到 110 个字，简体中文，像杂志图注一样克制、具体、有画面，不用感叹号，不写口号和鸡汤。
- 植物名以用户给的为准，不要质疑或改名。照片只用来描写这一株此刻的样子（颜色、花叶的状态、周围环境），看不清就不写照片细节。
- 结合日期和节气，再自然带出一个关于这种植物的真实知识点；给了「已核对的资料」时只能从中选，没给时只写你非常确定的常识。不编造诗句、数据和研究。
- 用第二人称「你」或不出现人称都可以，不要写「我」。{extra}"""


def call_deepseek(system, user_content, max_tokens=1200):
    key = api_key()
    if not key:
        return 400, {'error': 'no_key', 'message': '还没有配置 DeepSeek API Key'}
    body = {'model': MODEL, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user_content}],
            'thinking': {'type': 'disabled'}, 'response_format': {'type': 'json_object'}, 'max_tokens': max_tokens}
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method='POST', headers={
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=90, context=CTX) as r:
            data = json.loads(r.read())
    except urllib.error.HTTPError as e:
        msg = {401: 'AI 服务的 Key 无效。', 402: 'AI 服务余额不足。', 429: '请求太频繁，稍后再试。'}.get(e.code, f'AI 服务返回错误（{e.code}）')
        return 502, {'error': 'upstream', 'status': e.code, 'message': msg}
    except Exception as e:
        return 502, {'error': 'network', 'message': '连不上 AI 服务，稍后再试。', 'detail': str(e)[:200]}
    choice = data['choices'][0]
    content = (choice['message'].get('content') or '').strip()
    try:
        result = json.loads(content)
    except Exception:
        return 502, {'error': 'bad_json', 'message': 'AI 返回的内容不完整，再试一次。'}
    result['_meta'] = {'model': MODEL, 'seconds': round(time.time() - t0, 1)}
    return 200, result


def guess(image_b64):
    return call_deepseek(GUESS_PROMPT, [
        {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + image_b64}},
        {'type': 'text', 'text': '猜猜这是什么植物，按要求输出 json。'}], max_tokens=500)


def write_note(name, latin='', in_library=False, image_b64='', date='', term='', place='', known=None):
    facts = f'植物：{name}' + (f'（{latin}）' if latin else '') + f'\n日期：{date or "今天"}' + (f'，节气：{term}' if term else '') + (f'\n地点：{place}' if place else '')
    if known:   # 图鉴里核对过的资料：知识点只能从这里选，避免 AI 自己编
        facts += '\n已核对的资料（知识点只能从这里选一条改写，不要添加别的说法和数字）：\n' + '\n'.join('- ' + str(k)[:200] for k in known[:6])
    content = ([{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + image_b64}}] if image_b64 else []) + [
        {'type': 'text', 'text': facts + ('\n这是我拍下的照片。' if image_b64 else '\n没有照片。') + '按要求输出 json。'}]
    return call_deepseek(note_prompt(not in_library), content, max_tokens=500 if in_library else 1400)



# ───────────────────────── 多设备同步（扫码配对）
# 没有账号：一台设备生成 26 位同步码（130 位随机数），另一台扫码拿到同一个码，就共享同一份记录。
# 服务器只按同步码的哈希存取，不列目录、不认人；同步码就是钥匙。
# 存储：公开模式用阿里云 OSS（ZHIYU_OSS_BUCKET / ZHIYU_OSS_ENDPOINT；凭证来自函数角色，或 ZHIYU_OSS_AK_ID / ZHIYU_OSS_AK_SECRET），
#       本地开发没配 OSS 时存在 ./_sync/ 目录里。
import base64, hashlib, hmac, re
from email.utils import formatdate

SID_RE = re.compile(r'^[A-Z2-7]{26}$')
PKEY_RE = re.compile(r'^(g:)?[a-z0-9]{1,24}$')
OSS_BUCKET = os.environ.get('ZHIYU_OSS_BUCKET', '')
OSS_ENDPOINT = os.environ.get('ZHIYU_OSS_ENDPOINT', 'oss-cn-shanghai-internal.aliyuncs.com')
SYNC_DIR = os.path.join(ROOT, '_sync')
STATE_MAX = 4 * 1024 * 1024
PHOTO_MAX = 4 * 1024 * 1024
SYNC_PER_IP = int(os.environ.get('SYNC_PER_IP_DAILY', '3000'))   # 每个访客每天的同步请求上限（防滥用）
PHOTO_PER_IP = int(os.environ.get('PHOTO_PER_IP_DAILY', '400'))  # 每个访客每天上传照片上限


def oss_creds():
    """优先用函数计算注入的临时凭证（绑定了角色时），否则用环境变量里的 AccessKey。"""
    ak = os.environ.get('ALIBABA_CLOUD_ACCESS_KEY_ID') or os.environ.get('ZHIYU_OSS_AK_ID', '')
    sk = os.environ.get('ALIBABA_CLOUD_ACCESS_KEY_SECRET') or os.environ.get('ZHIYU_OSS_AK_SECRET', '')
    tok = os.environ.get('ALIBABA_CLOUD_SECURITY_TOKEN', '') if os.environ.get('ALIBABA_CLOUD_ACCESS_KEY_ID') else ''
    return ak, sk, tok


def sync_ready():
    if OSS_BUCKET:
        ak, sk, _ = oss_creds()
        return bool(ak and sk)
    return not PUBLIC


def oss(method, key, data=None, ctype=''):
    ak, sk, tok = oss_creds()
    date = formatdate(usegmt=True)
    hdrs = {'Date': date}
    oss_h = ''
    if tok:
        hdrs['x-oss-security-token'] = tok
        oss_h = f'x-oss-security-token:{tok}\n'
    if ctype: hdrs['Content-Type'] = ctype
    sign = f'{method}\n\n{ctype}\n{date}\n{oss_h}/{OSS_BUCKET}/{key}'
    sig = base64.b64encode(hmac.new(sk.encode(), sign.encode(), hashlib.sha1).digest()).decode()
    hdrs['Authorization'] = f'OSS {ak}:{sig}'
    req = urllib.request.Request(f'https://{OSS_BUCKET}.{OSS_ENDPOINT}/{key}', data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=30, context=CTX) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404: return None
        raise


def store_get(key):
    if OSS_BUCKET: return oss('GET', key)
    f = os.path.join(SYNC_DIR, key)
    return open(f, 'rb').read() if os.path.exists(f) else None


def store_put(key, data, ctype):
    if OSS_BUCKET: return oss('PUT', key, data, ctype)
    f = os.path.join(SYNC_DIR, key)
    os.makedirs(os.path.dirname(f), exist_ok=True)
    with open(f + '.tmp', 'wb') as fh: fh.write(data)
    os.replace(f + '.tmp', f)


def space(sid):
    return 'sync/' + hashlib.sha256(('zhiyu/' + sid).encode()).hexdigest()[:40]


class Counter:
    def __init__(self, limit):
        self.limit, self.day, self.n, self.lock = limit, '', {}, threading.Lock()

    def take(self, ip):
        with self.lock:
            d = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 8 * 3600))
            if d != self.day: self.day, self.n = d, {}
            if self.n.get(ip, 0) >= self.limit: return False
            self.n[ip] = self.n.get(ip, 0) + 1
            return True


SYNC_COUNT, PHOTO_COUNT = Counter(SYNC_PER_IP), Counter(PHOTO_PER_IP)


def handle_sync(h, path, body):
    """返回 (状态码, dict) 或 (200, bytes) —— 照片直接回原始字节。"""
    sid = str(body.get('sid') or '')
    if not SID_RE.match(sid): return 400, {'message': '同步码不对'}
    if not sync_ready(): return 503, {'message': '同步服务还没开通'}
    ip = h.client_ip()
    up = path == '/api/sync/photo/put'
    if not (PHOTO_COUNT if up else SYNC_COUNT).take(ip): return 429, {'message': '今天同步次数太多了，明天再试'}
    base = space(sid)
    try:
        if path == '/api/sync/get':
            raw = store_get(base + '/state.json')
            return 200, {'state': json.loads(raw) if raw else None}
        if path == '/api/sync/put':
            st = body.get('state')
            if not isinstance(st, dict): return 400, {'message': '没有收到记录'}
            raw = json.dumps(st, ensure_ascii=False, separators=(',', ':')).encode()
            if len(raw) > STATE_MAX: return 413, {'message': '记录太大了'}
            store_put(base + '/state.json', raw, 'application/json')
            return 200, {'ok': True}
        key = str(body.get('key') or '')
        if not PKEY_RE.match(key): return 400, {'message': '照片编号不对'}
        okey = base + '/p/' + key.replace(':', '_') + '.jpg'
        if up:
            try: data = base64.b64decode(str(body.get('image') or '').split(',')[-1], validate=True)
            except Exception: return 400, {'message': '照片格式不对'}
            if not data[:3] == b'\xff\xd8\xff' or len(data) > PHOTO_MAX: return 400, {'message': '只收 4MB 以内的 JPEG'}
            store_put(okey, data, 'image/jpeg')
            return 200, {'ok': True}
        if path == '/api/sync/photo/get':
            data = store_get(okey)
            return (200, data) if data else (404, {'message': '云端没有这张照片'})
    except Exception as e:
        print('sync error', type(e).__name__, str(e)[:200], flush=True)
        return 502, {'message': '同步服务暂时连不上'}
    return 404, {'message': 'not found'}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        if args and '/api/' in str(args[0]):
            super().log_message(fmt, *args)

    def client_ip(self):
        xf = self.headers.get('X-Forwarded-For') or self.headers.get('X-Real-IP') or ''
        return (xf.split(',')[0].strip() or self.client_address[0])

    def cors(self):
        origin = (self.headers.get('Origin') or '').rstrip('/')
        if not PUBLIC or origin in ALLOWED or origin.startswith(('http://localhost', 'http://127.0.0.1')):
            self.send_header('Access-Control-Allow-Origin', origin or '*')
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.send_header('Access-Control-Max-Age', '86400')

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        if self.path.startswith('/api/'): self.cors()
        super().end_headers()

    def send_json(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_OPTIONS(self):
        self.send_response(204); self.end_headers()

    def do_GET(self):
        if self.path.startswith('/api/status'):
            return self.send_json(200, {'configured': bool(api_key()), 'model': MODEL, 'public': PUBLIC,
                                        'from_env': bool(os.environ.get('DEEPSEEK_API_KEY')),
                                        'remaining': QUOTA.remaining(self.client_ip()), 'per_ip': PER_IP, 'sync': sync_ready()})
        if PUBLIC or self.path.startswith('/config.local') or self.path.startswith('/_build') or self.path.endswith('.py'):
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > 8 * 1024 * 1024:
            return self.send_json(413, {'message': '图片太大了'})
        try:
            body = json.loads(self.rfile.read(n) or b'{}')
        except Exception:
            return self.send_json(400, {'message': '请求格式不对'})
        if self.path.startswith('/api/sync/'):
            code, obj = handle_sync(self, self.path, body)
            if isinstance(obj, bytes):
                self.send_response(200)
                self.send_header('Content-Type', 'image/jpeg')
                self.send_header('Content-Length', str(len(obj)))
                self.end_headers()
                return self.wfile.write(obj)
            return self.send_json(code, obj)
        if self.path == '/api/config':
            if PUBLIC:
                return self.send_json(403, {'message': '公开版不能在网页上修改 Key'})
            conf = load_conf()
            conf['deepseek_api_key'] = (body.get('apiKey') or '').strip()
            with open(CONF, 'w') as f:
                json.dump(conf, f)
            os.chmod(CONF, 0o600)
            return self.send_json(200, {'configured': bool(api_key())})
        if self.path in ('/api/guess', '/api/note'):
            img = (body.get('image') or '')[:3_000_000]
            name = (body.get('name') or '').strip()[:40]
            if self.path == '/api/guess' and not img:
                return self.send_json(400, {'message': '没有收到图片'})
            if self.path == '/api/note' and not name:
                return self.send_json(400, {'message': '没有收到植物名'})
            ip = self.client_ip()
            over = QUOTA.take(ip)
            if over:
                return self.send_json(429, {'error': 'quota_' + over, 'message': f'今天的 AI 次数用完了（每人每天 {PER_IP} 次），明天再来。记录照常可以保存。'
                                            if over == 'ip' else '今天全站的 AI 次数已经用完，明天再来。记录照常可以保存。'})
            if self.path == '/api/guess':
                code, obj = guess(img)
            else:
                code, obj = write_note(name, str(body.get('latin') or '')[:80], bool(body.get('inLibrary')), img,
                                       str(body.get('date') or '')[:20], str(body.get('term') or '')[:6], str(body.get('place') or '')[:40],
                                       [k for k in (body.get('known') or []) if isinstance(k, str)][:6])
            if code != 200: QUOTA.refund(ip)
            else: obj['_remaining'] = QUOTA.remaining(ip)
            return self.send_json(code, obj)
        if self.path in ('/api/identify', '/api/lookup'):
            img = body.get('image') or '' if self.path == '/api/identify' else ''
            name = (body.get('name') or '').strip()[:40] if self.path == '/api/lookup' else ''
            if self.path == '/api/identify' and not img:
                return self.send_json(400, {'message': '没有收到图片'})
            if self.path == '/api/lookup' and not name:
                return self.send_json(400, {'message': '没有收到植物名'})
            ip = self.client_ip()
            over = QUOTA.take(ip)
            if over == 'ip':
                return self.send_json(429, {'error': 'quota_ip', 'message': f'今天的识别次数用完了（每人每天 {PER_IP} 次），明天再来。图鉴和花历可以照常看。'})
            if over == 'global':
                return self.send_json(429, {'error': 'quota_global', 'message': '今天全站的识别次数已经用完，明天再来。图鉴和花历可以照常看。'})
            code, obj = identify(image_b64=img) if img else identify(name=name)
            if code != 200: QUOTA.refund(ip)
            if code == 200: obj['_remaining'] = QUOTA.remaining(ip)
            return self.send_json(code, obj)
        self.send_error(404)


if __name__ == '__main__':
    if PUBLIC:
        port = int(os.environ.get('FC_SERVER_PORT', '9000')); host = '0.0.0.0'
    else:
        port = int(sys.argv[sys.argv.index('--port') + 1]) if '--port' in sys.argv else 8803; host = '127.0.0.1'
    print(f'植遇 running at http://{host}:{port}  public={PUBLIC}', flush=True)
    ThreadingHTTPServer((host, port), Handler).serve_forever()
