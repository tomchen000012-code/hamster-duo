/* Local animation preview. It never fetches status, keys or remote services. */
(() => {
  "use strict";
  const spec = window.HAMSTER_ANIMATION_ASSETS || { agents: {} };
  const media = new Map();
  const cards = Array.from(document.querySelectorAll(".card")).map(el => ({
    el, canvas: el.querySelector("canvas"), context: el.querySelector("canvas").getContext("2d"),
    agent: el.dataset.agent, state: el.dataset.state,
    scene: spec.agents?.[el.dataset.agent]?.[el.dataset.state] || {}
  }));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const query = new URLSearchParams(location.search);
  const fixedTime = query.has("t") ? Math.max(0, Number(query.get("t")) || 0) : null;
  let playing = !reduced.matches && !query.has("paused") && fixedTime === null, speed = 1, time = fixedTime || 0, previous = null, manual = fixedTime !== null;
  const phase = (t, period) => ((t % period) + period) % period / period;
  const lerp = (a,b,t) => a + (b-a)*t;
  const paths = new Set();
  function collect(value) {
    if (!value || typeof value !== "object") return;
    for (const [key,item] of Object.entries(value)) {
      if (["src", "image", "sheet", "fallback"].includes(key) && typeof item === "string") paths.add(item);
      else if (typeof item === "object") collect(item);
    }
  }
  collect(spec.agents);
  function load(src) {
    return new Promise(resolve => {
      const image = new Image();
      image.onload = () => {media.set(src,image);resolve({src,ok:true});};
      image.onerror = () => resolve({src,ok:false});
      image.src = src;
    });
  }
  function source(layer,t) {
    const img = media.get(layer.src || layer.sheet || layer.image);
    if (!img) return null;
    let rect = layer.sourceRect || [0,0,img.naturalWidth,img.naturalHeight];
    if (layer.frames || layer.columns || layer.frameCount) {
      const count = layer.frameCount || layer.frames?.length || (layer.columns || 1) * (layer.rows || 1);
      const index = ((Math.floor(t*(layer.fps || 8)) % count) + count) % count;
      if (layer.frames) rect = layer.frames[index];
      else {
        const cols = layer.columns || count, rows = layer.rows || 1;
        const w=img.naturalWidth/cols,h=img.naturalHeight/rows;
        rect=[index%cols*w,Math.floor(index/cols)*h,w,h];
      }
    }
    return {img,rect};
  }
  function drawLayer(ctx,layer,t,role="static") {
    if (!layer) return;
    if (typeof layer === "string") layer={src:layer};
    const frame=source(layer,t);if(!frame)return;
    const rect=layer.rect || [0,0,1,1], [x,y,w,h]=rect;
    const pivot=layer.pivot || [.5,.5];
    const breathing=role==="body" ? Math.sin(t*Math.PI*2/(layer.period||3.4)) : 0;
    const bob=role==="runner" ? Math.sin(t*Math.PI*2*(layer.bobFrequency||4))*(layer.bob||0) : 0;
    ctx.save();
    if(role==="wheel") {
      // Rotate in unit-circle coordinates before the perspective scale. The
      // wheel stays on its axis while its tread rotates; the hamster is separate.
      ctx.translate(x+w*pivot[0],y+h*pivot[1]);ctx.scale(w,h);
      ctx.rotate((layer.direction||1)*t*Math.PI*2/(layer.period||2.4));
      ctx.drawImage(frame.img,...frame.rect,-pivot[0],-pivot[1],1,1);
    } else {
      ctx.translate(x+w*pivot[0],y+h*pivot[1]+bob);
      if(role==="body")ctx.scale(1+breathing*(layer.breatheX??.008),1+breathing*(layer.breatheY??.018));
      ctx.drawImage(frame.img,...frame.rect,-w*pivot[0],-h*pivot[1],w,h);
    }
    ctx.restore();
  }
  function snores(ctx,t,scene,agent) {
    const settings=scene.snores || {};
    if(settings.enabled===false)return;
    const origin=settings.origin||[.63,.38];
    const period=settings.period||3.6;
    for(let i=0;i<3;i++) {
      const p=phase(t-i*period/3,period);
      const alpha=Math.sin(Math.PI*p)*.67;
      const x=origin[0]+p*.14+Math.sin(p*Math.PI)*.014;
      const y=origin[1]-p*.22;
      const size=lerp(.04,.072,p);
      ctx.save();ctx.globalAlpha=alpha;
      ctx.translate(x,y);ctx.rotate(-.12+p*.17);
      ctx.fillStyle=agent==="codex"?"#a99476":"#929c9d";
      ctx.font=`600 ${size}px -apple-system, sans-serif`;
      ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("z",0,0);ctx.restore();
    }
  }
  function draw(card,t) {
    const {canvas,context:ctx,scene,state,agent}=card;
    ctx.setTransform(canvas.width,0,0,canvas.height,0,0);ctx.clearRect(0,0,1,1);
    const ready=Boolean(scene.fullScene || scene.layers || scene.image);
    card.el.querySelector(".asset-note").hidden=ready;
    card.el.querySelector(".asset-note").textContent="动画素材准备中 · 当前为静态参考";
    if(!ready){const img=media.get(scene.fallback);if(img)ctx.drawImage(img,.1,.1,.8,.8);return;}
    if(scene.fullScene)drawLayer(ctx,scene.fullScene,t);
    else if(scene.layers){
      const layers=scene.layers;
      drawLayer(ctx,layers.back,t);
      drawLayer(ctx,layers.stand,t);
      drawLayer(ctx,layers.wheel,t,"wheel");
      drawLayer(ctx,layers.nestBack,t);
      drawLayer(ctx,layers.runner,t,"runner");
      drawLayer(ctx,layers.body,t,"body");
      drawLayer(ctx,layers.nestFront,t);
      drawLayer(ctx,layers.front,t);
    }else drawLayer(ctx,{src:scene.image,rect:scene.rect||[.08,.08,.84,.84],pivot:[.5,.83]},t,state==="resting"?"body":"static");
    if(state==="resting")snores(ctx,t,scene,agent);
  }
  function drawAll(t){cards.forEach(card=>draw(card,t));}
  function syncControls(){
    document.querySelector("#play-label").textContent=playing?"暂停动画":"播放动画";
    document.querySelector("#play-symbol").textContent=playing?"Ⅱ":"▶";
    document.querySelector("#play-toggle").setAttribute("aria-pressed",String(!playing));
    document.querySelector("#motion-message").hidden=!reduced.matches||playing;
  }
  function animate(now){
    if(playing&&!manual){
      if(previous!==null)time+=Math.min((now-previous)/1000,.1)*speed;
      drawAll(time);
    }
    previous=now;requestAnimationFrame(animate);
  }
  document.querySelector("#play-toggle").addEventListener("click",()=>{manual=false;playing=!playing;syncControls();});
  document.querySelectorAll("[data-speed]").forEach(button=>button.addEventListener("click",()=>{
    speed=Number(button.dataset.speed);document.querySelectorAll("[data-speed]").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
  }));
  document.querySelectorAll("[data-size]").forEach(button=>button.addEventListener("click",()=>{
    document.body.classList.toggle("widget-size",button.dataset.size==="widget");document.querySelectorAll("[data-size]").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
  }));
  reduced.addEventListener?.("change",()=>{if(reduced.matches){playing=false;manual=false;syncControls();}});
  if(query.get("size")==="widget") {
    document.body.classList.add("widget-size");
    document.querySelectorAll("[data-size]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.size==="widget")));
  }
  function roundedBox(ctx,x,y,w,h,r) {
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
  }
  async function exportVideo() {
    const button=document.querySelector("#export-video");
    const types=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/mp4"];
    const mime=types.find(type=>window.MediaRecorder?.isTypeSupported(type));
    if(!mime){button.textContent="当前浏览器暂不支持导出";return;}
    button.disabled=true;button.textContent="正在保存 6 秒演示…";
    window.HAMSTER_EXPORT_STATE={phase:"recording",mime};
    const canvas=document.createElement("canvas");canvas.width=1120;canvas.height=1040;
    const ctx=canvas.getContext("2d");
    const scenes=cards.map(card=>{const c=document.createElement("canvas");c.width=640;c.height=640;return {...card,canvas:c,context:c.getContext("2d")};});
    const stream=canvas.captureStream(30),recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:7000000});
    const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    function frame(t) {
      ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle="#f6f5ed";ctx.fillRect(0,0,1120,1040);
      ctx.fillStyle="#7e856d";ctx.font='600 12px -apple-system,"PingFang SC",sans-serif';ctx.fillText("AGENT WATCH  ·  动画效果预览",48,43);
      ctx.fillStyle="#333b30";ctx.font='600 32px -apple-system,"PingFang SC",sans-serif';ctx.fillText("仓鼠状态动画",48,92);
      scenes.forEach((card,i)=>{
        const x=48+(i%2)*524,y=132+Math.floor(i/2)*421;
        ctx.fillStyle="#fffef9";roundedBox(ctx,x,y,500,397,24);ctx.fill();ctx.strokeStyle="#e4e4d7";ctx.lineWidth=1;ctx.stroke();
        ctx.fillStyle=card.agent==="codex"?"#b17b4e":"#87939e";ctx.beginPath();ctx.arc(x+26,y+29,4,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="#333b30";ctx.font='600 17px -apple-system,"PingFang SC",sans-serif';ctx.fillText(card.agent==="codex"?"Codex":"DeepSeek",x+39,y+35);
        ctx.fillStyle=card.state==="working"?"#a3744b":"#7b896d";ctx.font='15px -apple-system,"PingFang SC",sans-serif';ctx.fillText(card.state==="working"?"工作中":"休息中",x+423,y+35);
        draw(card,t);ctx.drawImage(card.canvas,x+95,y+45,310,310);
        ctx.fillStyle="#929786";ctx.font='14px -apple-system,"PingFang SC",sans-serif';ctx.textAlign="center";ctx.fillText(card.state==="working"?"跑轮转动 · 小脚交替":"轻轻呼吸 · Zzz 飘起",x+250,y+370);ctx.textAlign="left";
      });
      ctx.fillStyle="#939985";ctx.font='12px -apple-system,"PingFang SC",sans-serif';ctx.fillText("动作效果演示 · 无声音 · 不连接真实任务状态",48,1006);
    }
    frame(0);recorder.start();
    await new Promise((resolve,reject)=>{
      const begin=performance.now();
      function tick(now){
        try {
          const elapsed=Math.max(0,(now-begin)/1000);frame(Math.min(elapsed,6));
          if(elapsed<6)requestAnimationFrame(tick);else resolve();
        }catch(error){recorder.stop();stream.getTracks().forEach(track=>track.stop());reject(error);}
      }
      requestAnimationFrame(tick);
    });
    const stopped=new Promise(resolve=>{recorder.onstop=resolve;});recorder.stop();await stopped;stream.getTracks().forEach(track=>track.stop());
    const blob=new Blob(chunks,{type:mime});const url=URL.createObjectURL(blob);
    const filename="hamster-motion-preview."+(mime.startsWith("video/mp4")?"mp4":"webm");
    const link=document.createElement("a");link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    window.HAMSTER_EXPORT_STATE={phase:"complete",filename,mime,bytes:blob.size,duration:6};
    button.disabled=false;button.textContent="保存演示视频";
  }
  document.querySelector("#export-video").addEventListener("click",()=>exportVideo().catch(()=>{
    window.HAMSTER_EXPORT_STATE={phase:"failed"};const button=document.querySelector("#export-video");button.disabled=false;button.textContent="保存失败，点此重试";
  }));
  // Deterministic frame controls are local-only, useful for visual review/export.
  window.renderPreviewAt=(seconds)=>{manual=true;playing=false;time=Math.max(0,Number(seconds)||0);drawAll(time);syncControls();return {seconds:time,canvasCount:cards.length};};
  window.getHamsterPreviewState=()=>({version:spec.version,playing,speed,seconds:time,manual,ready:Boolean(spec.ready),cards:cards.map(c=>({agent:c.agent,state:c.state,animated:Boolean(c.scene.fullScene||c.scene.layers||c.scene.image)}))});
  window.HAMSTER_PREVIEW_READY=Promise.all(Array.from(paths,load)).then(results=>{
    window.HAMSTER_PREVIEW_ASSET_RESULTS=results;drawAll(time);syncControls();document.querySelector("#export-video").disabled=!spec.ready||results.some(r=>!r.ok);requestAnimationFrame(animate);return results;
  });
  syncControls();
})();
