import { build } from 'esbuild';
import { writeFileSync } from 'node:fs';

const result=await build({
  stdin:{loader:'jsx',resolveDir:process.cwd(),contents:`
    import React,{useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import './src/app/style.css';
    import FieldTrackers from './src/features/FieldTrackers.jsx';
    function Preview(){
      const [tracker,setTracker]=useState('travel');
      return <main className="content" style={{height:'100dvh',padding:'16px'}}>
        <div className="ft-workspace"><label>Tracker preview
          <select value={tracker} onChange={e=>setTracker(e.target.value)}>
            <option value="travel">ASM Travel</option><option value="visibility">Store Visibility</option>
          </select></label></div>
        <FieldTrackers key={tracker} user={{role:'ADMIN'}} tracker={tracker} previewOnly/>
      </main>;
    }
    createRoot(document.getElementById('root')).render(<Preview/>);
  `},
  bundle:true,write:false,minify:true,outfile:'preview.js',
  define:{'import.meta.env.VITE_API_BASE_URL':'""','process.env.NODE_ENV':'"production"'}
});
const source=ext=>result.outputFiles.find(file=>file.path.endsWith(ext)).text;
writeFileSync('../Tracker-Preview.html',`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ASM Travel & Store Visibility · Preview</title><style>${source('.css')}</style></head>
<body><div id="root"></div><script>${source('.js').replaceAll('</script','<\\/script')}</script></body></html>`);
