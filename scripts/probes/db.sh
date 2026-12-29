#!/usr/bin/env bash
# 依赖 db（PostgreSQL）的探测脚本：连上 AIDH_DEP_DB_ADDRESS，用 AIDH_DEP_DB_USER / PASSWORD 登录 AIDH_DEP_DB_DATABASE，
# 执行 SELECT 1，把结果写入 $AIDH_PROBE_RESULT。只用 bash 与 python3（平台探测工具），证据中不写口令。
set -euo pipefail

: "${AIDH_PROBE_RESULT:?AIDH_PROBE_RESULT 未设置}"

python3 -I - <<'PY'
import base64, hashlib, hmac, json, os, socket, struct, sys

out_path = os.environ["AIDH_PROBE_RESULT"]

def write(reachable, authenticated, evidence):
    # 本依赖没有声明具名约束，results 为空数组；说明文字只打到标准错误，不含口令。
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"reachable": reachable, "authenticated": authenticated, "results": []}, f, ensure_ascii=False)
    print(evidence, file=sys.stderr)

address = os.environ.get("AIDH_DEP_DB_ADDRESS", "")
user = os.environ.get("AIDH_DEP_DB_USER", "")
password = os.environ.get("AIDH_DEP_DB_PASSWORD", "")
database = os.environ.get("AIDH_DEP_DB_DATABASE", "")
host, _, port = address.rpartition(":")
if not host or not port.isdigit():
    write(False, False, "AIDH_DEP_DB_ADDRESS 不是 主机名:端口 形式")
    raise SystemExit(0)

def recv_exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("连接被关闭")
        buf += chunk
    return buf

def read_msg(sock):
    head = recv_exact(sock, 5)
    kind, length = head[:1], struct.unpack("!I", head[1:])[0]
    return kind, recv_exact(sock, length - 4)

def send(sock, kind, payload):
    sock.sendall(kind + struct.pack("!I", len(payload) + 4) + payload)

def error_fields(payload):
    fields = {}
    for part in payload.split(b"\x00"):
        if part:
            fields[chr(part[0])] = part[1:].decode("utf-8", "replace")
    return fields

def scram_client(sock):
    nonce = base64.b64encode(os.urandom(18)).decode()
    first_bare = f"n=,r={nonce}"
    first = ("n,," + first_bare).encode()
    mech = b"SCRAM-SHA-256\x00"
    send(sock, b"p", mech + struct.pack("!I", len(first)) + first)
    kind, payload = read_msg(sock)
    if kind == b"E":
        return error_fields(payload)
    code = struct.unpack("!I", payload[:4])[0]
    if code != 11:
        raise RuntimeError(f"意外的 SASL 消息 {code}")
    server_first = payload[4:].decode()
    attrs = dict(item.split("=", 1) for item in server_first.split(","))
    salt = base64.b64decode(attrs["s"])
    iterations = int(attrs["i"])
    if not attrs["r"].startswith(nonce):
        raise RuntimeError("服务端随机数不匹配")
    salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations)
    client_key = hmac.new(salted, b"Client Key", hashlib.sha256).digest()
    stored_key = hashlib.sha256(client_key).digest()
    final_wo_proof = f"c=biws,r={attrs['r']}"
    auth_message = f"{first_bare},{server_first},{final_wo_proof}".encode()
    signature = hmac.new(stored_key, auth_message, hashlib.sha256).digest()
    proof = bytes(a ^ b for a, b in zip(client_key, signature))
    final = f"{final_wo_proof},p={base64.b64encode(proof).decode()}".encode()
    send(sock, b"p", final)
    return None

try:
    sock = socket.create_connection((host, int(port)), timeout=10)
except OSError as exc:
    write(False, False, f"连不上 {host}:{port}：{type(exc).__name__}")
    raise SystemExit(0)

try:
    sock.settimeout(10)
    params = b"user\x00" + user.encode() + b"\x00database\x00" + database.encode() + b"\x00\x00"
    body = struct.pack("!I", 196608) + params
    sock.sendall(struct.pack("!I", len(body) + 4) + body)
    authenticated = False
    while True:
        kind, payload = read_msg(sock)
        if kind == b"E":
            fields = error_fields(payload)
            code = fields.get("C", "")
            write(True, False, f"服务端拒绝登录或连接，SQLSTATE {code}")
            raise SystemExit(0)
        if kind == b"R":
            code = struct.unpack("!I", payload[:4])[0]
            if code == 0:
                authenticated = True
            elif code == 3:
                send(sock, b"p", password.encode() + b"\x00")
            elif code == 5:
                salt = payload[4:8]
                inner = hashlib.md5(password.encode() + user.encode()).hexdigest().encode()
                outer = b"md5" + hashlib.md5(inner + salt).hexdigest().encode()
                send(sock, b"p", outer + b"\x00")
            elif code == 10:
                err = scram_client(sock)
                if err is not None:
                    write(True, False, f"服务端拒绝登录，SQLSTATE {err.get('C', '')}")
                    raise SystemExit(0)
            elif code in (11, 12):
                continue
            else:
                write(True, False, f"不支持的认证方式 {code}")
                raise SystemExit(0)
        elif kind == b"Z":
            break
    query = b"SELECT 1\x00"
    send(sock, b"Q", query)
    ok = False
    while True:
        kind, payload = read_msg(sock)
        if kind == b"D":
            ok = True
        if kind == b"E":
            write(True, authenticated, f"登录成功但 SELECT 1 失败，SQLSTATE {error_fields(payload).get('C', '')}")
            raise SystemExit(0)
        if kind == b"Z":
            break
    send(sock, b"X", b"")
    write(True, authenticated and ok, "登录成功，SELECT 1 返回 1 行" if ok else "登录成功但 SELECT 1 没有返回行")
except SystemExit:
    raise
except (OSError, ConnectionError) as exc:
    write(True, False, f"握手中断：{type(exc).__name__}")
except Exception as exc:  # 协议异常也如实报告，不带口令
    write(True, False, f"握手失败：{type(exc).__name__}")
PY
