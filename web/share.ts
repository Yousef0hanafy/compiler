// The program travels inside the link itself, so no server is needed.
export function encodeSource(source:string):string {
  let binary="";
  for(const byte of new TextEncoder().encode(source)) binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
export function decodeSource(code:string):string|null {
  try {
    const binary=atob(code.replace(/-/g,"+").replace(/_/g,"/"));
    return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
  } catch { return null; }
}
