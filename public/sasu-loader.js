// 사수 로딩 화면 (두뇌 신경망 · 궤도 빛) — 사용자 제공 sasu-neural-loader.html 의 스크립트를 그대로 옮김.
// CSP(script-src 'self') 때문에 HTML 안에 넣지 않고 같은 주소 파일로 둔다.
// 쓰는 법: SasuLoader.show() / SasuLoader.hide(). 앱 시작은 아래 '앱이 뜨기 전' 부분이 알아서 부른다.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let active;
  let closing = Promise.resolve();

  function show(message = '사수를 준비하고 있어요') {
    if (active) {
      active.label.textContent = message;
      return;
    }
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;transition:opacity 220ms ease';
    const root = host.attachShadow({mode:'open'});
    root.innerHTML = `
      <style>
        :host{color-scheme:dark}
        .stage{height:100%;display:grid;place-items:center;overflow:auto;color:#edf2ff;font-family:system-ui,sans-serif;
          background:radial-gradient(ellipse at 50% 41%,#1a2851 0%,#131b30 39%,#11151e 74%)}
        .panel{text-align:center;width:min(94vw,720px);margin:auto;padding:16px 0}
        .brand{display:inline-flex;align-items:center;gap:10px;font-weight:750;letter-spacing:.025em}
        .mark{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#263653;color:#9bc7ff;font-size:25px}
        canvas{display:block;width:min(92vw,660px,97svh);aspect-ratio:520/320;height:auto;margin:5px auto 0}
        .label{margin:0;font-size:clamp(17px,3.7vw,22px);font-weight:650;letter-spacing:-.025em}
        .track{width:110px;height:3px;margin:20px auto 0;overflow:hidden;border-radius:5px;background:#293450}
        .track:after{content:'';display:block;width:44%;height:100%;border-radius:5px;background:linear-gradient(90deg,#78bbff,#c5a5ff);animation:scan 1.55s ease-in-out infinite alternate}
        @keyframes scan{to{transform:translateX(128%)}}
        @media(prefers-reduced-motion:reduce){.track:after{animation:none;width:100%}}
      </style>
      <div class="stage"><div class="panel">
        <div class="brand"><span class="mark" aria-hidden="true">›</span> 사수 SASU</div>
        <canvas width="1040" height="640" aria-hidden="true"></canvas>
        <p class="label" role="status"></p>
        <div class="track" aria-hidden="true"></div>
      </div></div>`;
    const label = root.querySelector('.label');
    label.textContent = message;
    const canvas = root.querySelector('canvas');
    const context = canvas.getContext('2d');
    const overlay = {host,label,frame:0};
    active = overlay;
    document.body.append(host);
    if (!context) return;

    let seed = 9237;
    const random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
    const points = [];
    const edges = [];
    // Build one continuous mesh across the whole brain silhouette.
    for (let index = 0; index < 480; index++) {
      const angle = random() * Math.PI * 2;
      const radius = index < 105 ? .94 + random()*.06 : Math.sqrt(random());
      const contour = 1 + .047*Math.sin(angle*7) + .029*Math.cos(angle*11);
      const horizontal = Math.cos(angle);
      const vertical = Math.sin(angle);
      const x = 258 + 213*radius*contour*horizontal + 20*radius*vertical;
      const y = 153 + (vertical > 0 ? 113 : 131)*radius*contour*vertical
        - 16*radius*horizontal + 11*radius*Math.sin(angle*2);
      points.push({
        x,y,side:x < 260 ? -1 : 1,phase:random()*Math.PI*2,size:.55+random()*1.35
      });
    }
    const linked = new Set();
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const nearby = points.map((b,j) => ({
        j,d:Math.hypot(b.x-a.x,b.y-a.y)
      })).filter(({j,d}) => j !== i && d < 35);
      nearby.sort((left,right) => left.d-right.d);
      for (const {j,d} of nearby.slice(0,6)) {
        const key = Math.min(i,j)*points.length+Math.max(i,j);
        if (linked.has(key)) continue;
        linked.add(key);
        edges.push({i,j,d,phase:random()});
      }
    }
    const stars = Array.from({length:44},() => [random()*520,random()*320,random()]);

    function draw(milliseconds) {
      const time = reduced.matches ? 0 : milliseconds / 1000;
      context.setTransform(2,0,0,2,0,0);
      context.clearRect(0,0,520,320);
      for (const [x,y,phase] of stars) {
        context.fillStyle = `rgba(151,179,255,${.14+.14*Math.sin(time+phase*6)})`;
        context.fillRect(x,y,1.5,1.5);
      }
      // Tilting ellipses and moving highlights make the orbits read in 3D.
      function drawOrbits(front) {
        const tau = Math.PI * 2;
        for (const [index, rx, baseRy, speed, rgb] of [
          [0,244,74,.86,'111,190,255'],
          [1,231,57,-.59,'191,141,255']
        ]) {
          const ry = baseRy + 12*Math.sin(time*.68+index*1.3);
          const tilt = (index ? .21 : -.25) + .09*Math.sin(time*.55+index);
          const phase = time*speed + (index ? 1.1 : 2.6);
          const start = front ? 0 : Math.PI;
          context.save();
          context.translate(260,157);
          context.rotate(tilt);
          context.lineWidth = front ? 1 : .75;
          context.strokeStyle = `rgba(${rgb},${front ? .34 : .18})`;
          context.beginPath();
          context.ellipse(0,0,rx,ry,0,start,start+Math.PI);
          context.stroke();
          for (let segment = 0; segment < 28; segment++) {
            const angle = ((phase-segment*.040*Math.sign(speed))%tau+tau)%tau;
            if ((angle < Math.PI) !== front) continue;
            const opacity = (1-segment/28)**1.7 * (front ? .9 : .45);
            context.lineWidth = 1.3 + 1.5*(1-segment/28);
            context.strokeStyle = `rgba(${rgb},${opacity})`;
            context.beginPath();
            context.ellipse(0,0,rx,ry,0,angle-.024,angle+.024);
            context.stroke();
          }
          const head = (phase%tau+tau)%tau;
          if ((head < Math.PI) === front) {
            const x = rx*Math.cos(head);
            const y = ry*Math.sin(head);
            light(x,y,front ? 14 : 9,rgb,front ? .85 : .45);
            context.fillStyle = front ? '#eef5ff' : `rgb(${rgb})`;
            context.beginPath();
            context.arc(x,y,front ? 2.3 : 1.4,0,tau);
            context.fill();
          }
          context.restore();
        }
      }
      drawOrbits(false);
      context.lineWidth = 1;
      const positions = points.map(p => ({
        ...p,x:p.x+Math.sin(time*1.55+p.phase)*2,
        y:p.y+Math.cos(time*1.25+p.phase)*2
      }));
      const wave = (time * 85) % 425 - 85;
      for (const {i,j,d} of edges) {
        const a = positions[i];
        const b = positions[j];
        const energy = Math.exp(-((((a.x+b.x)/2-90-wave)/32)**2));
        context.strokeStyle = `rgba(${a.side<0?'108,178,255':'181,133,255'},${.10+(1-d/35)*.26+energy*.32})`;
        context.beginPath();
        context.moveTo(a.x,a.y);
        context.lineTo(b.x,b.y);
        context.stroke();
      }
      function light(x,y,r,color,alpha) {
        const glow = context.createRadialGradient(x,y,0,x,y,r);
        glow.addColorStop(0,`rgba(${color},${alpha})`);
        glow.addColorStop(1,`rgba(${color},0)`);
        context.fillStyle=glow;
        context.fillRect(x-r,y-r,r*2,r*2);
      }
      light(188,145,112,'66,131,255',.15);
      light(332,145,112,'144,91,255',.15);
      for (const p of positions) {
        const pulse = .5+.5*Math.sin(time*2+p.phase);
        if (p.size>1.74) light(p.x,p.y,8,p.side<0?'92,180,255':'180,126,255',.65*pulse);
        context.fillStyle = `rgba(${p.side<0?'171,217,255':'218,186,255'},${.4+.6*pulse})`;
        context.beginPath();
        context.arc(p.x,p.y,p.size*.8,0,Math.PI*2);
        context.fill();
      }
      for (const edge of edges) {
        if (edge.phase > .023) continue;
        const a = positions[edge.i];
        const b = positions[edge.j];
        const phase = (time*.8+edge.phase*61)%1;
        const x = a.x+(b.x-a.x)*phase;
        const y = a.y+(b.y-a.y)*phase;
        light(x,y,12,'149,190,255',.88);
        context.fillStyle='#f2efff';
        context.beginPath();
        context.arc(x,y,1.45,0,Math.PI*2);
        context.fill();
      }
      drawOrbits(true);
      if (!reduced.matches) overlay.frame = requestAnimationFrame(draw);
    }
    overlay.motionChanged = () => {
      cancelAnimationFrame(overlay.frame);
      draw(performance.now());
    };
    reduced.addEventListener('change',overlay.motionChanged);
    draw(performance.now());
  }

  function hide() {
    if (!active) return closing;
    const overlay = active;
    active = null;
    cancelAnimationFrame(overlay.frame);
    if (overlay.motionChanged) reduced.removeEventListener('change',overlay.motionChanged);
    overlay.host.style.pointerEvents = 'none';
    overlay.host.style.opacity = '0';
    closing = new Promise(resolve => {
      setTimeout(() => {
        overlay.host.remove();
        resolve();
      },reduced.matches ? 0 : 240);
    });
    return closing;
  }
  window.SasuLoader = {show,hide};
})();

// 앱이 뜨기 전: 0.4초가 지나도 안 떴을 때만 보인다 (빨리 뜨면 번쩍이지 않게).
// 앱(src/main.tsx)이 화면을 그리면 SasuLoader.hide() 로 서서히 사라진다. 도움말(boot-guard.js)이 뜰 때도 비켜 준다.
setTimeout(() => {
  if (!window.__sasuBooted && document.getElementById('boot-help')?.hidden !== false) window.SasuLoader.show()
}, 400)
