(() => {
  'use strict';

  const SIZE = 10;
  const LETTERS = 'ABCDEFGHIJ'.split('');
  const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
  const FLEET_TYPES = [4, 3, 2, 1];
  const PROFILE_KEY = 'seaBattleProfileV2';
  const SOUND_KEY = 'seaBattleSounds';

  const $ = (selector) => document.querySelector(selector);
  const els = {
    status: $('#statusText'), startChoices: $('#startChoices'), setupActions: $('#setupActions'),
    manualStart: $('#manualStart'), autoStart: $('#autoStart'), autoDuringSetup: $('#autoDuringSetup'),
    clearFleet: $('#clearFleet'), orientation: $('#orientationButton'), selectedShip: $('#selectedShipLabel'),
    fleetPicker: $('#fleetPicker'), playAgain: $('#playAgain'), sound: $('#soundToggle'),
    playerBoard: $('#playerBoard'), enemyBoard: $('#enemyBoard'), playerRows: $('#playerRows'), enemyRows: $('#enemyRows'),
    playerColumns: $('#playerColumns'), enemyColumns: $('#enemyColumns'), playerBoardHint: $('#playerBoardHint'),
    enemyBoardHint: $('#enemyBoardHint'), playerSunk: $('#playerSunkCount'), aiSunk: $('#aiSunkCount'),
    playerHits: $('#playerHitCount'), aiHits: $('#aiHitCount'), playerShots: $('#playerShotCount'), aiShots: $('#aiShotCount'),
    leader: $('#leaderStatus'), playerFleet: $('#playerFleet'), enemyFleet: $('#enemyFleet'),
    wins: $('#winsStat'), losses: $('#lossesStat'), games: $('#gamesStat'), best: $('#bestStat'),
    learning: $('#learningStatus'), resetStats: $('#resetStats'),
    resultDialog: $('#resultDialog'), resultMessage: $('#resultMessage'), resultDetails: $('#resultDetails'),
  };

  const defaultProfile = () => ({
    wins: 0, losses: 0, games: 0, bestWinShots: null,
    total: { playerShots: 0, playerHits: 0, aiShots: 0, aiHits: 0, aiSunk: 0 },
    learning: { rounds: 0, placementHeat: Array.from({ length: SIZE }, () => Array(SIZE).fill(0)) },
    recent: [],
  });

  function loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
      if (!saved || typeof saved !== 'object') return defaultProfile();
      const profile = { ...defaultProfile(), ...saved };
      profile.total = { ...defaultProfile().total, ...(saved.total || {}) };
      profile.learning = { ...defaultProfile().learning, ...(saved.learning || {}) };
      profile.learning.placementHeat = Array.from({ length: SIZE }, (_, r) =>
        Array.from({ length: SIZE }, (_, c) => Number(profile.learning.placementHeat?.[r]?.[c]) || 0));
      profile.recent = Array.isArray(saved.recent) ? saved.recent.slice(0, 20) : [];
      for (const key of ['wins', 'losses', 'games']) profile[key] = Math.max(0, Number(profile[key]) || 0);
      if (!Number.isFinite(profile.bestWinShots)) profile.bestWinShots = null;
      return profile;
    } catch {
      return defaultProfile();
    }
  }

  const state = {
    phase: 'choice',
    orientation: 'H',
    selectedSize: 4,
    nextShipId: 1,
    player: null,
    enemy: null,
    match: { playerShots: 0, playerHits: 0, playerSunk: 0, aiShots: 0, aiHits: 0, aiSunk: 0 },
    profile: loadProfile(),
    aiTimer: null,
    cooldownTimer: null,
    finalSoundTimer: null,
    aiThinking: false,
    playerCooldown: false,
    soundOn: true,
  };

  function getStored(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch { return fallback; }
  }
  function saveProfile() {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile)); } catch {}
  }
  function makeBoard() {
    return {
      grid: Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({ state: 'water', shipId: null }))),
      ships: [],
    };
  }
  const inBounds = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  const keyOf = (r, c) => `${r},${c}`;
  const randomInt = (max) => Math.floor(Math.random() * max);
  const shuffle = (items) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };

  function createAudio(src) {
    const audio = new Audio(src);
    audio.preload = 'auto';
    return audio;
  }
  const sounds = {
    fire: createAudio('sounds/cannon_fire_1.ogg'),
    miss: createAudio('sounds/cannon_miss_1.ogg'),
    hit: createAudio('sounds/cannon_hit_ship_short.ogg'),
    sunk: createAudio('sounds/ship_destroyed_short.ogg'),
    defeat: createAudio('sounds/defeat.ogg'),
    victory: createAudio('sounds/victory.ogg'),
  };
  let soundReadyAt = 0;
  function playSound(name, cutoffMs = null) {
    if (!state.soundOn || !sounds[name]) return;
    const audio = sounds[name].cloneNode();
    const volume = name === 'sunk' ? 0.38 : ['victory', 'defeat'].includes(name) ? 0.58 : 0.27;
    audio.volume = volume;
    if (cutoffMs !== null) {
      const startedAt = performance.now();
      const fadeMs = 100;
      const fadeTimer = window.setInterval(() => {
        const elapsed = performance.now() - startedAt;
        if (elapsed >= cutoffMs) {
          window.clearInterval(fadeTimer);
          audio.pause();
          audio.currentTime = 0;
        } else if (elapsed >= cutoffMs - fadeMs) {
          audio.volume = volume * (cutoffMs - elapsed) / fadeMs;
        }
      }, 20);
      audio.addEventListener('ended', () => window.clearInterval(fadeTimer), { once: true });
      audio.play().catch(() => window.clearInterval(fadeTimer));
      return;
    }
    audio.play().catch(() => {});
  }
  function playShotResult(result) {
    if (!state.soundOn) return;
    // Keep shot cues below one second so the next side's effects cannot overlap them.
    playSound('fire', 400);
    window.setTimeout(() => playSound(result, 400), 450);
    soundReadyAt = Date.now() + 900;
  }

  function countOfSize(ships, size) {
    return ships.filter((ship) => ship.size === size).length;
  }
  function remainingOfSize(ships, size) {
    return FLEET.filter((shipSize) => shipSize === size).length - countOfSize(ships, size);
  }
  function nextAvailableSize() {
    return FLEET_TYPES.find((size) => remainingOfSize(state.player.ships, size) > 0) || null;
  }

  function canPlace(board, row, col, size, orientation) {
    const cells = [];
    for (let i = 0; i < size; i++) {
      const r = row + (orientation === 'V' ? i : 0);
      const c = col + (orientation === 'H' ? i : 0);
      if (!inBounds(r, c) || board.grid[r][c].state !== 'water') return false;
      cells.push([r, c]);
    }
    for (const [r, c] of cells) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr, cc = c + dc;
          if (inBounds(rr, cc) && board.grid[rr][cc].shipId !== null) return false;
        }
      }
    }
    return true;
  }

  function placeShip(board, row, col, size, orientation) {
    const ship = { id: state.nextShipId++, size, orientation, cells: [], hits: 0, sunk: false };
    for (let i = 0; i < size; i++) {
      const r = row + (orientation === 'V' ? i : 0);
      const c = col + (orientation === 'H' ? i : 0);
      board.grid[r][c] = { state: 'ship', shipId: ship.id };
      ship.cells.push([r, c]);
    }
    board.ships.push(ship);
    return ship;
  }

  function removeShip(board, shipId) {
    const ship = board.ships.find((item) => item.id === shipId);
    if (!ship) return;
    for (const [r, c] of ship.cells) board.grid[r][c] = { state: 'water', shipId: null };
    board.ships = board.ships.filter((item) => item.id !== shipId);
  }

  // Backtracking makes auto-placement reliable even with the no-touch rule.
  function createRandomFleet() {
    const board = makeBoard();
    function placeNext(index) {
      if (index >= FLEET.length) return true;
      const size = FLEET[index];
      const options = [];
      for (const orientation of ['H', 'V']) {
        for (let r = 0; r < SIZE; r++) {
          for (let c = 0; c < SIZE; c++) options.push([r, c, orientation]);
        }
      }
      shuffle(options);
      for (const [r, c, orientation] of options) {
        if (!canPlace(board, r, c, size, orientation)) continue;
        const ship = placeShip(board, r, c, size, orientation);
        if (placeNext(index + 1)) return true;
        removeShip(board, ship.id);
      }
      return false;
    }
    if (!placeNext(0)) throw new Error('Не удалось разместить флот. Попробуйте ещё раз.');
    return board;
  }

  function setStatus(message) { els.status.textContent = message; }

  function makeMiniShip(size) {
    const mini = document.createElement('span');
    mini.className = 'mini-ship';
    mini.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < size; i++) mini.appendChild(document.createElement('i'));
    return mini;
  }

  function renderFleetPicker() {
    els.fleetPicker.replaceChildren();
    for (const size of FLEET_TYPES) {
      const left = remainingOfSize(state.player.ships, size);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fleet-choice';
      button.disabled = left === 0;
      button.setAttribute('aria-pressed', String(state.selectedSize === size));
      button.setAttribute('aria-label', `${size}-палубный корабль, осталось ${left}`);
      button.append(makeMiniShip(size));
      const label = document.createElement('span');
      label.textContent = `${size} пал. ×${left}`;
      button.appendChild(label);
      button.addEventListener('click', () => {
        state.selectedSize = size;
        renderFleetPicker();
        renderPlacementPreview();
      });
      els.fleetPicker.appendChild(button);
    }
    const available = nextAvailableSize();
    if (!available) {
      els.selectedShip.textContent = 'флот готов';
      return;
    }
    if (remainingOfSize(state.player.ships, state.selectedSize) === 0) state.selectedSize = available;
    els.selectedShip.textContent = `${state.selectedSize} ${state.selectedSize === 1 ? 'палуба' : 'палубы'}`;
    for (const [i, button] of [...els.fleetPicker.children].entries()) {
      button.setAttribute('aria-pressed', String(FLEET_TYPES[i] === state.selectedSize));
    }
  }

  function renderFleetGroup(container, ships, title, setup = false) {
    container.replaceChildren();
    const titleEl = document.createElement('div');
    titleEl.className = 'fleet-row';
    titleEl.innerHTML = `<span>${title}</span>`;
    container.appendChild(titleEl);
    for (const size of FLEET_TYPES) {
      const total = FLEET.filter((n) => n === size).length;
      const shipsOfSize = ships.filter((ship) => ship.size === size);
      const left = setup ? total - shipsOfSize.length : shipsOfSize.filter((ship) => !ship.sunk).length;
      const row = document.createElement('div');
      row.className = `fleet-row${left === 0 ? ' is-complete' : ''}`;
      row.appendChild(makeMiniShip(size));
      const name = document.createElement('span');
      name.textContent = `${size}-палубный`;
      const count = document.createElement('strong');
      count.textContent = `${left}/${total}`;
      count.setAttribute('aria-label', `${left} осталось`);
      row.append(name, count);
      container.appendChild(row);
    }
  }

  function cellLabel(board, row, col, isPlayer) {
    const cell = board.grid[row][col];
    const coord = `${LETTERS[col]}${row + 1}`;
    if (cell.state === 'miss') return `${coord}, мимо`;
    if (cell.state === 'hit') return `${coord}, попадание`;
    if (cell.state === 'sunk') return `${coord}, потопленный корабль`;
    if (isPlayer && cell.shipId !== null) return `${coord}, корабль`;
    if (!isPlayer && cell.state === 'ship') return `${coord}, неразведанная клетка`;
    return `${coord}, море`;
  }

  function renderBoard(element, board, isPlayer) {
    element.replaceChildren();
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = board.grid[r][c];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'sb-cell';
        button.dataset.row = String(r);
        button.dataset.col = String(c);
        button.setAttribute('role', 'gridcell');
        button.setAttribute('aria-label', cellLabel(board, r, c, isPlayer));
        if (cell.state === 'miss') { button.classList.add('is-miss'); button.textContent = '•'; }
        if (cell.state === 'hit') { button.classList.add('is-hit'); button.textContent = '✦'; }
        if (cell.state === 'sunk') { button.classList.add('is-sunk'); button.textContent = '×'; }
        if (isPlayer && cell.shipId !== null) {
          const ship = board.ships.find((item) => item.id === cell.shipId);
          button.classList.add('is-ship');
          if (ship) {
            if (ship.orientation === 'V') button.classList.add('vertical');
            const index = ship.cells.findIndex(([sr, sc]) => sr === r && sc === c);
            if (ship.size === 1) button.classList.add('ship-single');
            else if (index === 0) button.classList.add('ship-start');
            else if (index === ship.cells.length - 1) button.classList.add('ship-end');
          }
        }
        if (isPlayer) {
          const setupReady = state.phase === 'setup';
          button.disabled = !setupReady;
          if (setupReady) button.addEventListener('click', onPlayerCellClick);
        } else {
          // Enemy ships stay hidden, but their cells must still accept a shot.
          const targetable = cell.state === 'water' || cell.state === 'ship';
          const canShoot = state.phase === 'battle' && !state.aiThinking && !state.playerCooldown && targetable;
          button.disabled = !canShoot;
          if (canShoot) button.addEventListener('click', onEnemyCellClick);
        }
        element.appendChild(button);
      }
    }
  }

  function renderAxes() {
    for (const target of [els.playerColumns, els.enemyColumns]) {
      target.replaceChildren(...LETTERS.map((letter) => {
        const span = document.createElement('span'); span.textContent = letter; return span;
      }));
    }
    for (const target of [els.playerRows, els.enemyRows]) {
      target.replaceChildren(...Array.from({ length: SIZE }, (_, i) => {
        const span = document.createElement('span'); span.textContent = String(i + 1); return span;
      }));
    }
  }

  function renderStats() {
    const { profile, match } = state;
    els.playerSunk.textContent = String(match.playerSunk);
    els.aiSunk.textContent = String(match.aiSunk);
    els.playerHits.textContent = String(match.playerHits);
    els.aiHits.textContent = String(match.aiHits);
    els.playerShots.textContent = String(match.playerShots);
    els.aiShots.textContent = String(match.aiShots);

    const playerRank = match.playerSunk * 100 + match.playerHits;
    const aiRank = match.aiSunk * 100 + match.aiHits;
    els.leader.classList.toggle('player-leads', playerRank > aiRank);
    els.leader.classList.toggle('ai-leads', aiRank > playerRank);
    els.leader.textContent = playerRank === aiRank ? 'Пока ничья' : playerRank > aiRank ? 'Ты ведёшь' : 'Ведёт компьютер';

    els.wins.textContent = String(profile.wins);
    els.losses.textContent = String(profile.losses);
    els.games.textContent = String(profile.games);
    els.best.textContent = profile.bestWinShots === null ? '—' : `${profile.bestWinShots} выстр.`;
    const rounds = profile.learning.rounds;
    const aiAccuracy = profile.total.aiShots ? Math.round(profile.total.aiHits / profile.total.aiShots * 100) : 0;
    els.learning.textContent = rounds
      ? `Тактика учитывает расстановки из ${rounds} ${roundWord(rounds)}. Точность компьютера за всё время: ${aiAccuracy}%.`
      : 'Компьютер начнёт учитывать расстановки и результаты выстрелов после первой завершённой партии.';
  }

  function roundWord(n) {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'партии';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'партий';
    return 'партий';
  }

  function renderAll() {
    renderAxes();
    renderBoard(els.playerBoard, state.player, true);
    renderBoard(els.enemyBoard, state.enemy, false);
    const enemyBoardLocked = state.playerCooldown || state.aiThinking;
    els.enemyBoard.classList.toggle('is-cooldown', enemyBoardLocked);
    els.enemyBoard.setAttribute('aria-busy', String(enemyBoardLocked));
    renderFleetGroup(els.playerFleet, state.player.ships, 'Твой флот', state.phase === 'choice' || state.phase === 'setup');
    renderFleetGroup(els.enemyFleet, state.enemy.ships, 'Флот противника');
    renderStats();
    els.startChoices.hidden = state.phase !== 'choice';
    els.setupActions.hidden = state.phase !== 'setup';
    els.playAgain.hidden = state.phase !== 'over';
    if (state.phase === 'setup') renderFleetPicker();
    updateBoardHints();
  }

  function updateBoardHints() {
    if (state.phase === 'choice') {
      els.playerBoardHint.textContent = 'Выбери способ расстановки';
      els.enemyBoardHint.textContent = 'Поле скрыто до начала боя';
    } else if (state.phase === 'setup') {
      els.playerBoardHint.textContent = 'Кликни по клетке, чтобы поставить корабль';
      els.enemyBoardHint.textContent = 'Сначала расставь флот';
    } else if (state.phase === 'battle' && state.aiThinking) {
      els.playerBoardHint.textContent = 'Компьютер выбирает цель…';
      els.enemyBoardHint.textContent = 'Ход компьютера';
    } else if (state.phase === 'battle' && state.playerCooldown) {
      els.playerBoardHint.textContent = 'Подожди ответа компьютера';
      els.enemyBoardHint.textContent = 'Поле временно недоступно';
    } else if (state.phase === 'battle') {
      els.playerBoardHint.textContent = 'Здесь виден твой флот и выстрелы компьютера';
      els.enemyBoardHint.textContent = 'Твой ход — выбери клетку';
    } else {
      els.playerBoardHint.textContent = 'Партия завершена';
      els.enemyBoardHint.textContent = 'Нажми «Сыграть ещё раз»';
    }
  }

  function renderPlacementPreview(row = null, col = null) {
    for (const cell of els.playerBoard.querySelectorAll('.sb-cell')) cell.classList.remove('is-preview', 'is-invalid');
    if (state.phase !== 'setup' || row === null || col === null) return;
    const cells = [];
    let valid = true;
    for (let i = 0; i < state.selectedSize; i++) {
      const r = row + (state.orientation === 'V' ? i : 0);
      const c = col + (state.orientation === 'H' ? i : 0);
      if (!inBounds(r, c)) { valid = false; continue; }
      if (state.player.grid[r][c].state !== 'water') valid = false;
      cells.push(els.playerBoard.querySelector(`[data-row="${r}"][data-col="${c}"]`));
    }
    const aroundValid = canPlace(state.player, row, col, state.selectedSize, state.orientation);
    for (const cell of cells) cell?.classList.add(aroundValid ? 'is-preview' : 'is-invalid');
    if (!valid) setStatus('Этот корабль не поместится здесь. Попробуй другую клетку или поверни его.');
  }

  function onPlayerCellClick(event) {
    if (state.phase !== 'setup') return;
    const row = Number(event.currentTarget.dataset.row);
    const col = Number(event.currentTarget.dataset.col);
    const cell = state.player.grid[row][col];
    if (cell.shipId !== null) {
      const removed = state.player.ships.find((ship) => ship.id === cell.shipId);
      removeShip(state.player, cell.shipId);
      if (removed) state.selectedSize = removed.size;
      setStatus('Корабль снят. Поставь его снова или выбери другой.');
      renderAll();
      return;
    }
    if (remainingOfSize(state.player.ships, state.selectedSize) <= 0) {
      state.selectedSize = nextAvailableSize();
      renderAll();
      return;
    }
    if (!canPlace(state.player, row, col, state.selectedSize, state.orientation)) {
      setStatus('Корабли не должны пересекаться или соприкасаться, даже по диагонали.');
      renderPlacementPreview(row, col);
      return;
    }
    placeShip(state.player, row, col, state.selectedSize, state.orientation);
    const next = nextAvailableSize();
    if (next !== null) state.selectedSize = next;
    renderAll();
    if (state.player.ships.length === FLEET.length) {
      beginBattle();
    } else {
      setStatus(`Корабль поставлен. Осталось разместить ещё ${FLEET.length - state.player.ships.length}.`);
    }
  }

  function fleetPlacementMessage() {
    const next = nextAvailableSize();
    return next === null
      ? 'Флот готов! Сейчас твой первый ход.'
      : `Выбери корабль и кликни по полю. Начни с ${next}-палубного.`;
  }

  function autoPlacePlayerFleet() {
    state.player = createRandomFleet();
    state.phase = 'battle';
    state.aiThinking = false;
    beginBattle();
  }

  function beginManualSetup() {
    if (state.phase !== 'choice') return;
    state.phase = 'setup';
    state.selectedSize = 4;
    setStatus(fleetPlacementMessage());
    renderAll();
  }

  function beginBattle() {
    if (state.phase === 'over') return;
    state.phase = 'battle';
    state.aiThinking = false;
    state.playerCooldown = false;
    renderAll();
    setStatus('Расстановка завершена — твой первый ход. Нажми на клетку поля противника.');
  }

  function resetMatch() {
    if (state.aiTimer) window.clearTimeout(state.aiTimer);
    if (state.cooldownTimer) window.clearTimeout(state.cooldownTimer);
    state.aiTimer = null;
    state.cooldownTimer = null;
    state.phase = 'choice';
    state.orientation = 'H';
    state.selectedSize = 4;
    state.nextShipId = 1;
    state.aiThinking = false;
    state.playerCooldown = false;
    state.player = makeBoard();
    state.enemy = createRandomFleet();
    state.match = { playerShots: 0, playerHits: 0, playerSunk: 0, aiShots: 0, aiHits: 0, aiSunk: 0 };
    els.orientation.textContent = 'Повернуть: горизонтально';
    setStatus('Выбери способ расстановки, чтобы начать.');
    renderAll();
  }

  function isAllSunk(board) { return board.ships.length > 0 && board.ships.every((ship) => ship.sunk); }

  function shoot(shooter, target, row, col) {
    const cell = target.grid[row][col];
    if (cell.state !== 'water' && cell.state !== 'ship') return null;
    if (shooter === 'player') state.match.playerShots++;
    else state.match.aiShots++;
    if (cell.shipId === null) {
      cell.state = 'miss';
      return 'miss';
    }
    cell.state = 'hit';
    const ship = target.ships.find((item) => item.id === cell.shipId);
    ship.hits++;
    if (shooter === 'player') state.match.playerHits++;
    else state.match.aiHits++;
    if (ship.hits === ship.size) {
      ship.sunk = true;
      for (const [r, c] of ship.cells) target.grid[r][c].state = 'sunk';
      if (shooter === 'player') state.match.playerSunk++;
      else state.match.aiSunk++;
      return 'sunk';
    }
    return 'hit';
  }

  function finishGame(winner) {
    if (state.phase !== 'battle') return;
    if (state.aiTimer) window.clearTimeout(state.aiTimer);
    if (state.cooldownTimer) window.clearTimeout(state.cooldownTimer);
    state.aiTimer = null;
    state.cooldownTimer = null;
    state.aiThinking = false;
    state.playerCooldown = false;
    state.phase = 'over';
    if (winner === 'player') {
      state.profile.wins++;
      if (state.profile.bestWinShots === null || state.match.playerShots < state.profile.bestWinShots) {
        state.profile.bestWinShots = state.match.playerShots;
      }
    } else state.profile.losses++;
    state.profile.games++;
    for (const [field, value] of Object.entries(state.match)) state.profile.total[field] = (state.profile.total[field] || 0) + value;

    // Reveal of the finished board is now fair game; use completed layouts as a soft prior next round.
    state.profile.learning.rounds++;
    for (const ship of state.player.ships) {
      for (const [r, c] of ship.cells) state.profile.learning.placementHeat[r][c]++;
    }
    state.profile.recent.unshift({
      date: new Date().toISOString(), winner,
      playerShots: state.match.playerShots, playerHits: state.match.playerHits,
      aiShots: state.match.aiShots, aiHits: state.match.aiHits,
    });
    state.profile.recent = state.profile.recent.slice(0, 20);
    saveProfile();
    renderAll();
    const won = winner === 'player';
    setStatus(won
      ? `Победа! Ты потопил весь флот за ${state.match.playerShots} выстрелов.`
      : `Компьютер победил за ${state.match.aiShots} выстрелов. Он запомнил расстановку для следующих партий.`);
    els.resultMessage.textContent = won ? 'Ты победил! Взять реванш?' : 'Вы проиграли! Взять реванш?';
    els.resultDetails.textContent = won
      ? `Ты потопил весь флот за ${state.match.playerShots} выстрелов.`
      : `Компьютер победил за ${state.match.aiShots} выстрелов.`;
    els.resultDialog.returnValue = 'no';
    if (state.soundOn) {
      const delay = Math.max(0, soundReadyAt - Date.now());
      state.finalSoundTimer = window.setTimeout(() => {
        state.finalSoundTimer = null;
        playSound(won ? 'victory' : 'defeat');
      }, delay);
    }
    els.resultDialog.showModal();
  }

  function onEnemyCellClick(event) {
    if (state.phase !== 'battle' || state.aiThinking || state.playerCooldown) return;
    const row = Number(event.currentTarget.dataset.row);
    const col = Number(event.currentTarget.dataset.col);
    const result = shoot('player', state.enemy, row, col);
    if (!result) return;
    playShotResult(result);
    const coord = `${LETTERS[col]}${row + 1}`;
    if (isAllSunk(state.enemy)) { renderAll(); finishGame('player'); return; }
    state.aiThinking = true;
    state.playerCooldown = true;
    renderAll();
    setStatus(result === 'miss' ? `${coord}: мимо. Компьютер ответит через секунду.`
      : result === 'sunk' ? `${coord}: корабль потоплен! Компьютер ответит через секунду.`
      : `${coord}: попадание! Компьютер ответит через секунду.`);
    state.aiTimer = window.setTimeout(aiTurn, 1000);
    state.cooldownTimer = window.setTimeout(() => {
      state.cooldownTimer = null;
      if (state.phase !== 'battle') return;
      state.playerCooldown = false;
      renderAll();
      if (!state.aiThinking) setStatus('Твой ход — выбери клетку поля противника.');
    }, 2000);
  }

  function findHitClusters(board) {
    const hits = new Set();
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (board.grid[r][c].state === 'hit') hits.add(keyOf(r, c));
    }
    const clusters = [];
    while (hits.size) {
      const first = hits.values().next().value;
      hits.delete(first);
      const [r0, c0] = first.split(',').map(Number);
      const cluster = [[r0, c0]];
      for (let i = 0; i < cluster.length; i++) {
        const [r, c] = cluster[i];
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const k = keyOf(r + dr, c + dc);
          if (!hits.has(k)) continue;
          hits.delete(k);
          cluster.push(k.split(',').map(Number));
        }
      }
      clusters.push(cluster);
    }
    return clusters;
  }

  function nearSunkenShip(board, row, col) {
    for (const ship of board.ships.filter((item) => item.sunk)) {
      for (const [r, c] of ship.cells) {
        if (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1) return true;
      }
    }
    return false;
  }

  function targetCandidates(board, clusters) {
    const candidates = new Set();
    for (const cluster of clusters) {
      const sameRow = cluster.every(([r]) => r === cluster[0][0]);
      const sameCol = cluster.every(([, c]) => c === cluster[0][1]);
      let ends = [];
      if (cluster.length === 1 || (!sameRow && !sameCol)) {
        for (const [r, c] of cluster) ends.push([r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]);
      } else if (sameRow) {
        const cols = cluster.map(([, c]) => c).sort((a, b) => a - b);
        ends = [[cluster[0][0], cols[0] - 1], [cluster[0][0], cols.at(-1) + 1]];
      } else {
        const rows = cluster.map(([r]) => r).sort((a, b) => a - b);
        ends = [[rows[0] - 1, cluster[0][1]], [rows.at(-1) + 1, cluster[0][1]]];
      }
      for (const [r, c] of ends) {
        if (inBounds(r, c) && board.grid[r][c].state === 'water' && !nearSunkenShip(board, r, c)) candidates.add(keyOf(r, c));
      }
    }
    return candidates;
  }

  function placementAllowed(board, cells, clusters) {
    for (const [r, c] of cells) {
      if (!inBounds(r, c) || ['miss', 'sunk'].includes(board.grid[r][c].state) || nearSunkenShip(board, r, c)) return false;
    }
    const cellKeys = new Set(cells.map(([r, c]) => keyOf(r, c)));
    const touched = clusters.filter((cluster) => cluster.some(([r, c]) => cellKeys.has(keyOf(r, c))));
    return touched.length <= 1 && touched.every((cluster) => cluster.every(([r, c]) => cellKeys.has(keyOf(r, c))));
  }

  function calculateDensity(board) {
    const density = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
    const clusters = findHitClusters(board);
    const remaining = board.ships.filter((ship) => !ship.sunk).map((ship) => ship.size);
    for (const size of remaining) {
      for (const orientation of ['H', 'V']) {
        for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
          const cells = Array.from({ length: size }, (_, i) => [r + (orientation === 'V' ? i : 0), c + (orientation === 'H' ? i : 0)]);
          if (!placementAllowed(board, cells, clusters)) continue;
          const rounds = state.profile.learning.rounds;
          let placementWeight = 1;
          if (rounds) {
            const prior = cells.reduce((sum, [rr, cc]) => sum + state.profile.learning.placementHeat[rr][cc] / rounds, 0) / cells.length;
            placementWeight += Math.min(1.2, prior * 2.5);
          }
          for (const [rr, cc] of cells) {
            if (board.grid[rr][cc].state === 'water') density[rr][cc] += placementWeight;
          }
        }
      }
    }
    return density;
  }

  function chooseAiCell() {
    // Hide unhit player ships from the targeting algorithm. The AI knows only
    // its misses, hits, sunk ships, and the fleet sizes that remain.
    const board = {
      grid: state.player.grid.map((row) => row.map((cell) => ({
        state: cell.state === 'ship' ? 'water' : cell.state,
        shipId: null,
      }))),
      ships: state.player.ships.map((ship) => ({
        size: ship.size,
        sunk: ship.sunk,
        cells: ship.sunk ? ship.cells : [],
      })),
    };
    const clusters = findHitClusters(board);
    const density = calculateDensity(board);
    let pool = targetCandidates(board, clusters);
    if (!pool.size) {
      pool = new Set();
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (board.grid[r][c].state === 'water' && !nearSunkenShip(board, r, c)) pool.add(keyOf(r, c));
      }
    }
    if (!pool.size) return null;
    const ranked = [...pool].map((key) => {
      const [r, c] = key.split(',').map(Number);
      return { r, c, score: density[r][c] };
    }).sort((a, b) => b.score - a.score);
    if (ranked[0].score <= 0) return [ranked[0].r, ranked[0].c];
    // Small tie-breaking variation keeps the computer from repeating one rigid pattern.
    const top = ranked.filter((candidate) => candidate.score >= ranked[0].score * 0.82);
    const choice = top[randomInt(top.length)];
    return [choice.r, choice.c];
  }

  function aiTurn() {
    if (state.phase !== 'battle') return;
    const target = chooseAiCell();
    if (!target) { finishGame('player'); return; }
    const [row, col] = target;
    const result = shoot('ai', state.player, row, col);
    if (!result) return;
    playShotResult(result);
    if (isAllSunk(state.player)) { finishGame('ai'); return; }
    state.aiThinking = false;
    renderAll();
    setStatus(result === 'miss'
      ? `Компьютер стрелял в ${LETTERS[col]}${row + 1} — мимо. Твой ход через секунду.`
      : result === 'sunk'
        ? `Компьютер потопил корабль в ${LETTERS[col]}${row + 1}. Твой ход через секунду.`
        : `Компьютер попал в ${LETTERS[col]}${row + 1}. Твой ход через секунду.`);
  }

  els.manualStart.addEventListener('click', beginManualSetup);
  els.autoStart.addEventListener('click', autoPlacePlayerFleet);
  els.autoDuringSetup.addEventListener('click', autoPlacePlayerFleet);
  els.clearFleet.addEventListener('click', () => {
    state.player = makeBoard();
    state.selectedSize = 4;
    setStatus('Поле очищено. Расставь корабли заново или выбери авторасстановку.');
    renderAll();
  });
  els.orientation.addEventListener('click', () => {
    state.orientation = state.orientation === 'H' ? 'V' : 'H';
    els.orientation.textContent = `Повернуть: ${state.orientation === 'H' ? 'горизонтально' : 'вертикально'}`;
    setStatus(`Выбрана ориентация: ${state.orientation === 'H' ? 'горизонтальная' : 'вертикальная'}.`);
  });
  els.playerBoard.addEventListener('pointerover', (event) => {
    const cell = event.target.closest('.sb-cell');
    if (cell && state.phase === 'setup') renderPlacementPreview(Number(cell.dataset.row), Number(cell.dataset.col));
  });
  els.playerBoard.addEventListener('pointerleave', () => renderPlacementPreview());
  els.playAgain.addEventListener('click', resetMatch);
  els.resultDialog.addEventListener('close', () => {
    if (els.resultDialog.returnValue === 'yes') resetMatch();
  });

  state.soundOn = getStored(SOUND_KEY, '1') !== '0';
  els.sound.checked = state.soundOn;
  els.sound.addEventListener('change', () => {
    state.soundOn = els.sound.checked;
    try { localStorage.setItem(SOUND_KEY, state.soundOn ? '1' : '0'); } catch {}
    if (state.soundOn) playSound('fire', 400);
  });
  els.resetStats.addEventListener('click', () => {
    if (!window.confirm('Сбросить сохранённые результаты и тактическую память компьютера в этом браузере?')) return;
    state.profile = defaultProfile();
    saveProfile();
    renderStats();
  });

  resetMatch();
})();
