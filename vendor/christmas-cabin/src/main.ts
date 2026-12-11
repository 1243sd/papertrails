// 必须最先执行：尽早注册 window.wallpaperPropertyListener
import './app/wallpaperBridge';
import './ui/ui.css';
import { App } from './app/App';
import { startEmbedded } from './embedded';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
if (import.meta.env.MODE === 'papertrails') {
  startEmbedded((openMemories) => new App(canvas, ui, openMemories));
} else {
  void new App(canvas, ui).start();
}
