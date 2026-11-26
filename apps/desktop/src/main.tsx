import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ModelLab } from './screens/ModelLab';
import './styles.css';

function Root() {
  const [lab, setLab] = useState(() => window.location.hash === '#model-lab');

  useEffect(() => {
    const onHash = () => setLab(window.location.hash === '#model-lab');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  return lab ? <ModelLab /> : <App />;
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('缺少 #root 容器');
}

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
