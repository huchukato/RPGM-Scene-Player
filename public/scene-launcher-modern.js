/*:
 * @plugindesc Scene launcher for RPGM Scene Player (modern RPG Maker MZ 1.7+)
 * @author RPGM Scene Player
 *
 * @help
 * This plugin is used for games running on RPG Maker MZ 1.7.0 and later.
 * It extends the legacy launcher with fixes for Electron renderer changes and
 * modern video plugins (PKD_VPlayer).
 */

(function() {
  'use strict';

  var fs = require('fs');
  var path = require('path');
  var launchConfig = null;

  // Electron 30+ removes process.mainModule; RPG Maker expects it
  if (!process.mainModule) {
    try {
      process.mainModule = { filename: require('url').fileURLToPath(window.location.href) };
    } catch (e) {
      process.mainModule = { filename: window.location.href.replace('file://', '') };
    }
  }

  // Forward renderer errors and promise rejections to the console for debugging
  window.addEventListener('error', function(event) {
    console.error('[RPGMSceneLauncher] unhandled error:', event.message, event.filename, event.lineno, event.error && event.error.stack);
  });

  window.onerror = function(message, source, lineno, colno, error) {
    console.error('[RPGMSceneLauncher] window.onerror:', message, source, lineno, colno, error && error.stack);
    return false;
  };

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

  var _Graphics_createPixiApp = Graphics._createPixiApp;
  Graphics._createPixiApp = function() {
    _Graphics_createPixiApp.call(this);
    if (this._app && this._app.renderer) {
      this._app.renderer.backgroundAlpha = 0;
      this._canvas.style.background = 'transparent';
      this._canvas.style.zIndex = '2';
    }
  };

  function trace(label, data) {
    console.log('[RPGMSceneLauncher:MZ]', label, data === undefined ? '' : data);
  }

  var sceneDialogueAdvance = false;

  function resolveSceneSpeaker(syntax) {
    var event = $dataCommonEvents && $dataCommonEvents[60];
    if (!event || !event.list) return '';
    var speakerId = null;
    for (var i = 0; i < event.list.length - 1; i++) {
      var command = event.list[i];
      var next = event.list[i + 1];
      if (command.code !== 355 || next.code !== 655) continue;
      var match = /includes\("([^"]+)"\)/.exec(command.parameters[0]);
      var value = /setValue\(27, (\d+)\)/.exec(next.parameters[0]);
      if (match && value && syntax.indexOf(match[1]) !== -1) speakerId = Number(value[1]);
    }
    if (speakerId === null) return '';
    for (var j = 0; j < event.list.length; j++) {
      var condition = event.list[j];
      if (condition.code !== 111 || condition.parameters[1] !== 27 || condition.parameters[4] !== speakerId) continue;
      for (var k = j + 1; k < event.list.length; k++) {
        var candidate = event.list[k];
        if (candidate.code === 111 && candidate.parameters[1] === 27) break;
        if (candidate.code !== 117) continue;
        var displayEvent = $dataCommonEvents[candidate.parameters[0]];
        if (displayEvent && /^DISPLAY /.test(displayEvent.name)) {
          return displayEvent.name.replace(/^DISPLAY /, '');
        }
      }
    }
    return '';
  }

  function showSceneDialogue() {
    sceneDialogueAdvance = false;
    var raw = String($gameVariables.value(21) || '');
    var separator = raw.indexOf('.');
    var syntax = separator >= 0 ? raw.slice(0, separator) : '';
    var message = separator >= 0 ? raw.slice(separator + 1) : raw;
    var actor = $gameActors.actor(1);
    message = message.replace(/1Hero/g, actor ? actor.name() : 'Hero');
    var speaker = resolveSceneSpeaker(syntax);
    var dialogue = document.getElementById('rpgm-scene-dialogue');
    if (!dialogue) {
      dialogue = document.createElement('div');
      dialogue.id = 'rpgm-scene-dialogue';
      dialogue.style.cssText = 'position:fixed;left:50%;bottom:6vh;transform:translateX(-50%);box-sizing:border-box;width:min(86vw,900px);padding:22px 30px;border:2px solid rgba(255,255,255,.8);border-radius:10px;background:rgba(0,0,0,.8);color:#fff;font:24px/1.4 sans-serif;text-align:center;text-shadow:0 2px 3px #000;z-index:1000;pointer-events:none;';
      var name = document.createElement('div');
      name.id = 'rpgm-scene-dialogue-name';
      name.style.cssText = 'margin-bottom:6px;color:#f4d58d;font-weight:bold;font-size:18px;text-transform:uppercase;';
      dialogue.appendChild(name);
      var text = document.createElement('div');
      text.id = 'rpgm-scene-dialogue-text';
      dialogue.appendChild(text);
      document.body.appendChild(dialogue);
    }
    document.getElementById('rpgm-scene-dialogue-name').textContent = speaker;
    document.getElementById('rpgm-scene-dialogue-text').textContent = message;
    dialogue.style.display = 'block';
    return Math.max(2500, Math.min(6500, 1500 + message.length * 48));
  }

  function hideSceneDialogue() {
    var dialogue = document.getElementById('rpgm-scene-dialogue');
    if (dialogue) dialogue.style.display = 'none';
  }

  function advanceSceneDialogue() {
    var dialogue = document.getElementById('rpgm-scene-dialogue');
    if (dialogue && dialogue.style.display !== 'none') sceneDialogueAdvance = true;
  }

  window.addEventListener('keydown', function(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      advanceSceneDialogue();
    }
  });
  window.addEventListener('mousedown', advanceSceneDialogue);

  var _Game_Interpreter_updateWaitMode = Game_Interpreter.prototype.updateWaitMode;
  Game_Interpreter.prototype.updateWaitMode = function() {
    if (this._waitMode === 'rpgmSceneDialogue') {
      if (!sceneDialogueAdvance && Date.now() < this._rpgmSceneDialogueUntil) return true;
      sceneDialogueAdvance = false;
      this._waitMode = '';
      hideSceneDialogue();
      return false;
    }
    return _Game_Interpreter_updateWaitMode.call(this);
  };

  var _Scene_Boot_start = Scene_Boot.prototype.start;
  Scene_Boot.prototype.start = function() {
    if (launchConfig) {
      trace('boot-launch-config', { sceneId: launchConfig.sceneId, commands: launchConfig.commands.length });
      DataManager.setupNewGame();
      var screen = $dataSystem && $dataSystem.advanced;
      if (screen && screen.screenWidth > 0 && screen.screenHeight > 0) {
        Graphics.resize(screen.screenWidth, screen.screenHeight);
      }
      trace('new-game-ready', { mapId: $gameMap.mapId(), playerX: $gamePlayer.x, playerY: $gamePlayer.y });
      SceneManager.goto(Scene_Map);
    } else {
      _Scene_Boot_start.call(this);
    }
  };

  var _Game_Interpreter_executeCommand = Game_Interpreter.prototype.executeCommand;
  Game_Interpreter.prototype.executeCommand = function() {
    if (this._rpgmScenePlayerScene) {
      var command = this.currentCommand();
      console.log('[RPGMSceneLauncher:MZ] command', JSON.stringify(command ? {
        index: this._index,
        code: command.code,
        parameters: command.parameters
      } : { index: this._index, command: null }));
    }
    return _Game_Interpreter_executeCommand.call(this);
  };

  var _Game_Interpreter_command357 = Game_Interpreter.prototype.command357;
  Game_Interpreter.prototype.command357 = function(params) {
    if (this._rpgmScenePlayerScene) trace('plugin-command', params);
    return _Game_Interpreter_command357.call(this, params);
  };

  var _Game_Interpreter_command117 = Game_Interpreter.prototype.command117;
  Game_Interpreter.prototype.command117 = function(params) {
    if (this._rpgmScenePlayerScene && params[0] === 3) {
      return true;
    }
    if (this._rpgmScenePlayerScene && params[0] === 60) {
      this._rpgmSceneDialogueUntil = Date.now() + showSceneDialogue();
      this.setWaitMode('rpgmSceneDialogue');
      return true;
    }
    var result = _Game_Interpreter_command117.call(this, params);
    if (this._rpgmScenePlayerScene && this._childInterpreter) {
      this._childInterpreter._rpgmScenePlayerScene = true;
    }
    return result;
  };

  var _Scene_Map_start = Scene_Map.prototype.start;
  Scene_Map.prototype.start = function() {
    _Scene_Map_start.call(this);
    trace('scene-map-start', {
      mapId: $gameMap.mapId(),
      hasSpriteset: !!this._spriteset,
      renderer: Graphics._app && Graphics._app.renderer ? Graphics._app.renderer.type : null,
      webgl: !!document.createElement('canvas').getContext('webgl')
    });

    // Simulate a user gesture so MZ video autoplay is allowed
    try {
      var gesture = new MouseEvent('mousedown', { bubbles: true });
      document.dispatchEvent(gesture);
      if (typeof Video !== 'undefined' && Video._onUserGesture) {
        Video._onUserGesture();
      }
    } catch (e) {
      console.warn('[RPGMSceneLauncher] gesture simulation failed:', e);
    }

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
    interpreter._rpgmScenePlayerScene = true;
    interpreter.setup(list, config.eventId || 1);
    $gameMap._interpreter = interpreter;
    trace('interpreter-started', { eventId: config.eventId || 1, commandCount: list.length });

    // Cinematic view
    $gamePlayer.setTransparent(true);
    if ($gameSystem && typeof $gameSystem.disableMenu === 'function') {
      $gameSystem.disableMenu();
    }

    // Close the game window once the scene interpreter finishes
    var checkInterval = setInterval(function() {
      if ($gameMap._interpreter && !$gameMap._interpreter.isRunning()) {
        trace('interpreter-finished', { index: $gameMap._interpreter._index });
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
