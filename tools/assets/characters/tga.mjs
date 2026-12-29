import fs from 'node:fs';
export function readTga(f){const b=fs.readFileSync(f);const idl=b[0],type=b[2],w=b.readUInt16LE(12),h=b.readUInt16LE(14),bpp=b[16],desc=b[17];let o=18+idl;const c=bpp>>3;const out=Buffer.allocUnsafe(w*h*c);
 if(type===2||type===3){b.copy(out,0,o,o+w*h*c);}else if(type===10){let i=0;while(i<w*h){const p=b[o++],n=(p&127)+1;if(p&128){for(let k=0;k<n;k++)b.copy(out,(i++)*c,o,o+c);o+=c;}else{b.copy(out,i*c,o,o+n*c);i+=n;o+=n*c;}}}else throw new Error('tga type '+type);
 if(c>=3)for(let i=0;i<out.length;i+=c){const t=out[i];out[i]=out[i+2];out[i+2]=t;}
 if(!(desc&32)){const r=w*c,t=Buffer.allocUnsafe(r);for(let y=0;y<h>>1;y++){const a=y*r,z=(h-1-y)*r;out.copy(t,0,a,a+r);out.copy(out,a,z,z+r);t.copy(out,z);}}
 return{data:out,width:w,height:h,channels:c};}
