import './styles.css';
import Phaser from 'phaser';
import { GameScene } from './phaser/GameScene';
import { AppUI } from './ui/App';

const scene = new GameScene();

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'phaser-stage',
  width: 1280,
  height: 720,
  backgroundColor: '#160d26',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [scene],
});

const uiRoot = document.getElementById('ui-root');
if (uiRoot) {
  new AppUI(uiRoot, scene);
}
