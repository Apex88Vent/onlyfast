// Transform only Rollup-generated relative module targets before content hashing.
// Keep the original namespace, Vite preload wrapper and application instance.
export function retryBuiltImports() {
  return {
    name:'onlyfast-retry-built-imports',
    renderChunk(code,chunk) {
      if(!chunk.dynamicImports.length)return null;
      const output=code.replace(/\bimport\((["'])(\.\/[\w-]+-(?:!~\{\w+\}~|[\w-]{8})\.js)\1\)/g,
        (original,_quote,target)=>original+`.catch(async error=>{
          if(!(error instanceof TypeError) || !/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(error.message))throw error;
          await new Promise(resolve=>setTimeout(resolve,350));
          return import("${target}?onlyfast_recover=1").catch(()=>{throw error});
        })`);
      return output===code?null:{code:output,map:null};
    }
  };
}
