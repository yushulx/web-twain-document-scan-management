import DwtScanner from './DwtScanner';
import './App.css';

export default function App() {
  const productKey = import.meta.env.VITE_DWT_LICENSE_KEY ?? 'YOUR-TRIAL-LICENSE-KEY';
  return (
    <main className="App">
      <h1>React + Vite Document Scanner</h1>
      <DwtScanner productKey={productKey} />
    </main>
  );
}
