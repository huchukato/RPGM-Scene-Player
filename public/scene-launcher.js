/*:
 * @plugindesc Scene launcher for RPGM Scene Player
 * @author RPGM Scene Player
 *
 * @help
 * This plugin reads scene-launch.json from the game root and executes the
 * selected scene through the RPG Maker Game_Interpreter.
 */

(function() {
  'use strict';

  var fs = require('fs');
  var path = require('path');
  var launchConfig = null;

  // Forward renderer promise rejections to the console for debugging
  window.addEventListener('unhandledrejection', function(event) {
    console.error('RPGMSceneLauncher unhandledrejection:', event.reason, event.reason && event.reason.stack);
  });

  try {
    var base = process.mainModule ? path.dirname(process.mainModule.filename) : __dirname;
    var dirs = [base, path.resolve(base, '..', '..'), path.resolve(base, '..', '..', '..')];
    for (var i = 0; i < dirs.length; i++) {
      var candidate = path.join(dirs[i], 'scene-launch.json');
      if (fs.existsSync(candidate)) {
        launchConfig = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
        break;
      }
    }
  } catch (e) {
    console.error('RPGMSceneLauncher: failed to read scene-launch.json', e);
  }

  console.error('RPGMSceneLauncher: loaded, launchConfig=' + (launchConfig ? 'yes' : 'no'));

  var _Scene_Boot_start = Scene_Boot.prototype.start;
  Scene_Boot.prototype.start = function() {
    if (launchConfig) {
      console.error('RPGMSceneLauncher: Scene_Boot.start');
      Scene_Base.prototype.start.call(this);
      DataManager.setupNewGame();
      SceneManager.goto(Scene_Map);
    } else {
      _Scene_Boot_start.call(this);
    }
  };

  var _Scene_Map_start = Scene_Map.prototype.start;
  Scene_Map.prototype.start = function() {
    _Scene_Map_start.call(this);
    if (!Scene_Map.prototype._rpgmLaunched && launchConfig) {
      Scene_Map.prototype._rpgmLaunched = true;
      launchScene(launchConfig);
    }
  };

  var ipcRenderer = null;
  try {
    ipcRenderer = require('electron').ipcRenderer;
  } catch (e) {
    // not in Electron renderer (fallback will use window.close)
  }

  function launchScene(config) {
    var list = config.commands || [];
    if (list.length === 0) {
      console.warn('RPGMSceneLauncher: no commands to replay');
      return;
    }

    var interpreter = new Game_Interpreter(0);
    interpreter.setup(list, config.eventId || 1);
    $gameMap._interpreter = interpreter;

    // Cinematic view
    $gamePlayer.setTransparent(true);
    if ($gameSystem && typeof $gameSystem.disableMenu === 'function') {
      $gameSystem.disableMenu();
    }

    // Close the game window once the scene interpreter finishes
    var checkInterval = setInterval(function() {
      if ($gameMap._interpreter && !$gameMap._interpreter.isRunning()) {
        clearInterval(checkInterval);
        if (ipcRenderer) {
          ipcRenderer.send('scene-finished');
        } else {
          try { window.close(); } catch (err) {}
        }
      }
    }, 500);
  }
})();
