const controls=["","0","-0","-4%","12px","a+b&?🦀","-3rem","calc(100% - 2px)","a\\*b","\\!","|c||d|","🤝","\\","A\u0000B","-1A","\ufeff 𐐨x\uFEFF","𐐨a","👩🏽‍💻","ZzZ","ßé","tr_TR_TR","0-8044-2957-X","9783161484100","123456789X","\\a|b","a|b|c|d|e|f","   x\t"];
export function dev(t){
 const extra=t.fn==="numberToIdentifier"?["2","49","56","57","101","4309","1048576","3100000000"]:controls;
 return [...t.examples,...extra.filter(x=>!t.hidden.includes(x)&&!t.examples.includes(x))];
}
export function more(t) {
 const edges=t.fn==="numberToIdentifier"
   ? [10,26,52,54,64,128,256,1024,65536].flatMap(n=>[-1,0,1].map(k=>String(n*n+k)))
   : ["+5px","+0.20%", "-.09rem", "\\u0000🐣", "𠮷aé", "Ł|🚀|\\\\|c", "8💬","e\\u0301",
      "ab:ç", "A+B🛠️", "😀x|z","1020.30USD"," \u2003é 🐈 ", "0.3e2","a\\\\\\\\|b", "💬|é|z", "-9_#é"];
 return [...new Set([...dev(t),...edges.filter(v=>!t.hidden.includes(v))])];
}
