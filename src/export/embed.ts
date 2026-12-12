import type { GlyphSettings } from "../lab-document";
import { maskFor } from "../engine/mask";
import { input } from "../engine/renderer";
import { geometry, paint } from "../engine/geometry";
// Include only the alpha mask for this glyph. No font file or dependency on the lab.
export function embed(g: GlyphSettings, time: number, bg: string | null) {
  const mask = maskFor(g.char, g.font);
  let bytes = "";
  for (let i = 3; i < mask.data.length; i += 4) bytes += String.fromCharCode(mask.data[i]);
  return `<canvas width="1024" height="1024" style="width:100%;height:auto"></canvas><script>
(()=>{const el=document.currentScript.previousElementSibling,ctx=el.getContext('2d');
const alpha=atob("${btoa(bytes)}"),data=new Uint8ClampedArray(alpha.length*4);
for(let i=0;i<alpha.length;i++)data[i*4+3]=alpha.charCodeAt(i);
const render=${geometry.toString()},draw=${paint.toString()},start=performance.now();
function tick(now){if(!el.isConnected)return;
draw(ctx,render(${JSON.stringify(input(g))},{data,w:${mask.w},h:${mask.h}},${time}+(now-start)/1000),1024,${JSON.stringify(bg)});
if(!matchMedia('(prefers-reduced-motion: reduce)').matches)requestAnimationFrame(tick)}
tick(start)})();</script>`;
}
