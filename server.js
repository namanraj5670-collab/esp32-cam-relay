const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.CAM_PASSWORD || 'admin123';

const HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AuraCAM Cloud Live</title>
<style>
body{font-family:system-ui,sans-serif;background:#0b1120;color:#e2e8f0;margin:0;padding:12px;max-width:860px;margin:auto}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px}
.pill{padding:5px 10px;border-radius:999px;font-size:12px;font-weight:600;background:#1e293b}
.ok{background:#065f46;color:#a7f3d0}.err{background:#7f1d1d;color:#fecaca}.rec{background:#991b1b;color:#fff}
.frame{background:#000;border-radius:12px;overflow:hidden;min-height:220px;display:flex;align-items:center;justify-content:center}
#cam{width:100%;max-height:70vh;object-fit:contain;display:block}
.card{background:#111827;border:1px solid #1f2937;border-radius:12px;padding:12px;margin-top:12px}
.title{font-size:13px;color:#94a3b8;margin-bottom:8px;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
button{padding:10px 8px;border:1px solid #334155;border-radius:8px;background:#1e293b;color:#e2e8f0;font-weight:600;font-size:13px;cursor:pointer}
button.active{background:#0284c7;border-color:#38bdf8;color:#fff}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
input[type=range]{flex:1;min-width:150px}
#login{max-width:340px;margin:60px auto;background:#111827;padding:20px;border-radius:12px;border:1px solid #1f2937}
#login input{width:100%;padding:10px;margin:10px 0;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#fff;box-sizing:border-box}
#app{display:none}
</style></head><body>
<div id="login">
  <h3 style="margin-top:0">AuraCAM Worldwide Login</h3>
  <input id="pw" type="password" placeholder="Camera password">
  <button style="width:100%;background:#0284c7" onclick="connect()">Unlock Stream</button>
  <div id="err" style="color:#f87171;font-size:13px;margin-top:8px"></div>
</div>
<div id="app">
  <div class="bar">
    <div>
      <span id="camPill" class="pill err">Camera: Offline</span>
      <span id="recPill" class="pill rec">REC 00:00 / 15:00</span>
      <span id="sdPill" class="pill">SD: --</span>
      <span id="fpsPill" class="pill">0 FPS</span>
    </div>
  </div>
  <div class="frame"><img id="cam" alt="Waiting for ESP32-CAM..."></div>
  <div class="card">
    <div class="title">Resolution (Very Low = Smoothest &bull; Very High = Sharpest)</div>
    <div class="grid">
      <button id="r0" onclick="sendCmd('res',0)">Very Low<br><small>160&times;120</small></button>
      <button id="r1" onclick="sendCmd('res',1)">Low<br><small>320&times;240</small></button>
      <button id="r2" onclick="sendCmd('res',2)">Medium<br><small>640&times;480</small></button>
      <button id="r3" onclick="sendCmd('res',3)">High<br><small>800&times;600</small></button>
      <button id="r4" onclick="sendCmd('res',4)">HD<br><small>1280&times;720</small></button>
      <button id="r5" onclick="sendCmd('res',5)">Very High<br><small>1600&times;1200</small></button>
    </div>
  </div>
  <div class="card">
    <div class="title">Compression (Right = Smoother on Mobile Data)</div>
    <div class="row">
      <span style="font-size:12px">Sharp</span>
      <input id="qSlider" type="range" min="10" max="42" value="18" onchange="sendCmd('q',this.value)">
      <span style="font-size:12px">Smooth</span>
      <span id="qVal" class="pill">18</span>
    </div>
  </div>
  <div class="card">
    <div class="title">Flash &amp; Google Drive Status</div>
    <div class="row">
      <button id="f0" onclick="sendCmd('flash',0)">Flash OFF</button>
      <button id="f1" onclick="sendCmd('flash',1)">Flash ON</button>
      <button id="f2" onclick="sendCmd('flash',2)">Flash AUTO</button>
      <button onclick="sendCmd('sdretry',1)">Retry SD</button>
      <button onclick="sendCmd('uploadnow',1)">Upload Clip Now</button>
    </div>
    <div id="drvLine" style="font-size:12px;color:#94a3b8;margin-top:10px">Drive: Idle</div>
  </div>
</div>
<script>
let ws, lastUrl = null, frames = 0, lastTs = performance.now();
function fmt(s){ return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'); }
function connect(saved) {
  const pw = saved || document.getElementById('pw').value;
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
  ws = new WebSocket(proto + location.host + '/ws/view?key=' + encodeURIComponent(pw));
  ws.binaryType = 'blob';
  ws.onopen = () => {
    localStorage.setItem('cam_pw', pw);
    document.getElementById('login').style.display = 'none';
    document.getElementById('app').style.display = 'block';
  };
  ws.onclose = (e) => {
    if (e.code === 4001) {
      localStorage.removeItem('cam_pw');
      document.getElementById('err').textContent = 'Wrong password';
    } else {
      document.getElementById('camPill').textContent = 'Relay: Reconnecting...';
      setTimeout(() => connect(pw), 2500);
    }
  };
  ws.onmessage = (e) => {
    if (typeof e.data === 'string') {
      const d = JSON.parse(e.data);
      if (d.camOnline !== undefined) {
        const cp = document.getElementById('camPill');
        cp.textContent = d.camOnline ? 'Camera: Online' : 'Camera: Offline / Uploading';
        cp.className = 'pill ' + (d.camOnline ? 'ok' : 'err');
      }
      if (d.recSec !== undefined) {
        document.getElementById('recPill').textContent = (d.rec ? 'REC ' : 'IDLE ') + fmt(d.recSec) + ' / 15:00';
        const sd = document.getElementById('sdPill');
        sd.textContent = d.sdOk ? ('SD: ' + d.sdFreeMB + ' MB') : ('SD: ' + d.sdMsg);
        sd.className = 'pill ' + (d.sdOk ? 'ok' : 'err');
        document.getElementById('drvLine').textContent = 'Drive: ' + d.drv + ' (Uploaded: ' + d.upCnt + ')';
        for (let i = 0; i < 6; i++) document.getElementById('r'+i).className = d.res === i ? 'active' : '';
        for (let i = 0; i < 3; i++) document.getElementById('f'+i).className = d.flash === i ? 'active' : '';
        document.getElementById('qSlider').value = d.q;
        document.getElementById('qVal').textContent = d.q;
      }
    } else {
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      lastUrl = URL.createObjectURL(e.data);
      document.getElementById('cam').src = lastUrl;
      frames++;
      const now = performance.now();
      if (now - lastTs >= 1000) {
        document.getElementById('fpsPill').textContent = frames + ' FPS';
        frames = 0; lastTs = now;
      }
    }
  };
}
function sendCmd(cmd, val) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ cmd, val: Number(val) }));
}
const savedPw = localStorage.getItem('cam_pw');
if (savedPw) connect(savedPw);
</script></body></html>`;

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200); return res.end('OK'); }
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(HTML);
});

const wss = new WebSocketServer({ server });
let camSocket = null;
const viewers = new Set();

function notifyCamViewers() {
  if (camSocket && camSocket.readyState === 1) {
    camSocket.send(JSON.stringify({ viewers: viewers.size }));
  }
}
function broadcastJson(obj) {
  const msg = JSON.stringify(obj);
  for (const v of viewers) if (v.readyState === 1) v.send(msg);
}

wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.searchParams.get('key') !== SECRET) return ws.close(4001, 'Unauthorized');

  if (u.pathname === '/ws/cam') {
    camSocket = ws;
    broadcastJson({ camOnline: true });
    notifyCamViewers();
    ws.on('message', (data, isBinary) => {
      for (const v of viewers) {
        if (v.readyState === 1) v.send(data, { binary: isBinary });
      }
    });
    ws.on('close', () => {
      if (camSocket === ws) camSocket = null;
      broadcastJson({ camOnline: false });
    });
  } else if (u.pathname === '/ws/view') {
    viewers.add(ws);
    ws.send(JSON.stringify({ camOnline: !!(camSocket && camSocket.readyState === 1) }));
    notifyCamViewers();
    ws.on('message', (data) => {
      if (camSocket && camSocket.readyState === 1) camSocket.send(data.toString());
    });
    ws.on('close', () => {
      viewers.delete(ws);
      notifyCamViewers();
    });
  } else {
    ws.close();
  }
});

server.listen(PORT, () => console.log('Relay listening on ' + PORT));
