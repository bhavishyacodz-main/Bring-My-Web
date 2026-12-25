import { normalizeWebsitePalette } from "../website-appearance.js";
const definitions=[
 {id:"midnight",label:"Midnight Performance",background:"#101114",foreground:"#f8fafc",accent:"#d9f43b",surface:"#24272d",muted:"#b5bac4",accentText:"#17191f",border:"#3b4049",recommended:true},
 {id:"power-red",label:"Power Red",background:"#171717",foreground:"#f5f5f5",accent:"#ff4d5a",surface:"#252525",muted:"#b8b8b8",accentText:"#111111",border:"#454545",recommended:true},
 {id:"ocean",label:"Ocean Strength",background:"#071d2b",foreground:"#f0fafa",accent:"#00b8a9",surface:"#123b50",muted:"#a8c4ca",accentText:"#071d2b",border:"#285267",recommended:true},
 {id:"clean",label:"Clean Fitness",background:"#f8fafc",foreground:"#172033",accent:"#2563eb",surface:"#ffffff",muted:"#526176",accentText:"#ffffff",border:"#d8e0eb",recommended:true},
 {id:"arctic",label:"Arctic Minimal",background:"#eef4f8",foreground:"#142536",accent:"#0e7490",surface:"#ffffff",muted:"#526879",accentText:"#eef4f8",border:"#cbd9e2",recommended:true},
 {id:"royal",label:"Royal Energy",background:"#17132b",foreground:"#faf9ff",accent:"#a78bfa",surface:"#30245b",muted:"#c4b9e6",accentText:"#17132b",border:"#4a3b70"},
 {id:"inferno",label:"Inferno",background:"#19110d",foreground:"#fff7ed",accent:"#f97316",surface:"#392017",muted:"#d2b9a8",accentText:"#19110d",border:"#573522"},
 {id:"electric-blue",label:"Electric Blue",background:"#0b1220",foreground:"#eff6ff",accent:"#38bdf8",surface:"#17263c",muted:"#a9bfd5",accentText:"#0b1220",border:"#30445e"},
 {id:"emerald",label:"Emerald Drive",background:"#071a16",foreground:"#ecfdf5",accent:"#34d399",surface:"#123329",muted:"#a8c9bb",accentText:"#071a16",border:"#285443"},
 {id:"violet",label:"Neon Violet",background:"#160d24",foreground:"#faf5ff",accent:"#c084fc",surface:"#2b1940",muted:"#c5b1d8",accentText:"#160d24",border:"#4b3563"},
 {id:"crimson",label:"Crimson Pro",background:"#1b1018",foreground:"#fff1f2",accent:"#fb7185",surface:"#35202b",muted:"#d0b2bd",accentText:"#1b1018",border:"#553442"},
 {id:"sandstone",label:"Sandstone",background:"#211b16",foreground:"#fffaf2",accent:"#e8b66a",surface:"#352b22",muted:"#c8b9a5",accentText:"#211b16",border:"#594632"},
 {id:"fresh",label:"Fresh Start",background:"#f7faf7",foreground:"#1f3328",accent:"#246b45",surface:"#ffffff",muted:"#52665a",accentText:"#ffffff",border:"#d5e4d8"},
 {id:"skyline",label:"Skyline Blue",background:"#f4f8ff",foreground:"#1c2e4a",accent:"#2457a6",surface:"#ffffff",muted:"#52647c",accentText:"#ffffff",border:"#d6e1f1"},
 {id:"warm-light",label:"Warm Light",background:"#fcf7ef",foreground:"#35291f",accent:"#87512e",surface:"#ffffff",muted:"#665447",accentText:"#ffffff",border:"#e8dccb"}
];
export const GYM_PALETTES=Object.freeze(definitions.map(item=>normalizeWebsitePalette(item.id,item.label,item,item.recommended)));
