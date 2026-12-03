const palette=['#d34a43','#e8923c','#e0c341','#7b9b51','#398d85','#487ebc','#9468b0','#cc7399','#98734f','#333333','#ffffff'];
export const themes={basic:palette,pastel:['#e9a6a6','#f3bd9d','#f1dc9e','#b6d3a5','#a2d5cb','#a6c9e8','#bcb2df','#e6b6d4','#bd9f8d','#55515d','#ffffff'],autumn:['#b54e37','#d78135','#d6ae52','#a0a15c','#62784b','#426f6d','#805a71','#b8756b','#815c42','#42352c','#fff4db'],vintage:['#ad6865','#c79367','#d0b97b','#929a73','#66958a','#728aa2','#95849c','#bd91a2','#907663','#454747','#f8efdc'],nature:['#a25043','#c18c4e','#d3bd72','#8aa05b','#4a774c','#5b9993','#5f86aa','#9a809d','#80654c','#333c34','#ffffff'],mono:['#161616','#303030','#484848','#606060','#797979','#929292','#ababab','#c3c3c3','#dadada','#ededed','#ffffff']};
export function hexToHsl(hex){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min,l=(max+min)/2;
 let h=0,s=0;
 if(d){s=d/(1-Math.abs(2*l-1));h=max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;h*=60;}
 return {h:Math.round(h)%360,s:Math.round(s*100),l:Math.round(l*100)};
}
export function hslToHex(h,s,l){s/=100;l/=100;const a=s*Math.min(l,1-l);const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};return '#'+f(0)+f(8)+f(4);}

