import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles.css';
import { App } from './App';
import { webglSupport } from './ui/support';

const root = createRoot(document.getElementById('root')!);
const support = webglSupport();
if (support) {
  root.render(<App />);
} else {
  root.render(
    <div className="fallback">
      <h1>House, 2035</h1>
      <p>This walkthrough needs WebGL 2 and WebAssembly. Try a recent version of Chrome, Safari, Firefox or Edge.</p>
    </div>,
  );
}
