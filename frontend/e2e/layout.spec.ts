import { test, expect, type Page, type WebSocketRoute } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';

// Chaque écran doit tenir dans la fenêtre : ces cas sont ceux qui ont déjà été coupés.
const BACKEND = 'http://localhost:3199';
const sockets: Socket[] = [];
let token: string;

test.beforeAll(async () => {
  const response = await fetch(`${BACKEND}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'layout-tests' }),
  });
  ({ token } = await response.json());
});

const connect = () => new Promise<Socket>((resolve) => {
  const socket = io(BACKEND, { transports: ['websocket'] });
  sockets.push(socket);
  socket.on('connect', () => resolve(socket));
});
// Toujours avec accusé de réception : le serveur l'attend
const emit = (socket: Socket, event: string, data: unknown) =>
  new Promise<any>((resolve) => socket.emit(event, data, resolve));

async function addPlayers(roomCode: string, count: number) {
  for (let i = 1; i <= count; i++) {
    await emit(await connect(), 'join_room', { roomCode, pseudo: i === 1 ? 'Jean-Christophe-le-Magnifique' : `Joueur ${i}` });
  }
}

async function createRoom(players = 14) {
  const owner = await connect();
  const { roomCode } = await emit(owner, 'create_room', { musicProvider: 'youtube', token });
  await emit(owner, 'join_room', { roomCode, pseudo: 'Admin', isAdmin: true, forceOwnership: true, token });
  await addPlayers(roomCode, players);
  return roomCode as string;
}

const remember = (page: Page, entries: Record<string, string>) => page.addInitScript((values) => {
  for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
}, entries);

const overflow = (page: Page) => page.evaluate(() => ({
  x: document.documentElement.scrollWidth - innerWidth,
  y: document.documentElement.scrollHeight - innerHeight,
}));

// Réessayé : les animations d'entrée décalent la page de quelques pixels
const expectNoPageScroll = (page: Page) => expect.poll(() => overflow(page)).toEqual({ x: 0, y: 0 });

async function openAdmin(page: Page, players: number) {
  await remember(page, { adminToken: token });
  await page.goto('/admin-room');
  await expect(page).toHaveURL(/roomCode=/);
  await addPlayers(new URL(page.url()).searchParams.get('roomCode')!, players);
  await expect(page.locator('.admin-container tbody tr')).toHaveCount(players);
}

test.afterEach(() => sockets.splice(0).forEach((socket) => socket.close()));

const PHONES = [
  ['iPhone SE avec les barres', 375, 548],
  ['iPhone avec les barres', 390, 664],
  ['Android avec les barres', 360, 690],
  ['Android en plein écran', 360, 800],
] as const;

for (const [name, width, height] of PHONES) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('joueur : buzzer et morceau entiers au-dessus du classement', async ({ page }) => {
      const roomCode = await createRoom();
      await remember(page, { roomCode, pseudo: 'Testeur' });
      await page.goto(`/client?roomCode=${roomCode}&pseudo=Testeur`);
      const buzzer = page.getByRole('button', { name: /BUZZ/ });
      const music = page.getByText('En attente de la prochaine piste');
      await expect(music).toBeVisible();

      const bar = (await page.locator('.ranking-header').boundingBox())!;
      for (const element of [buzzer, music]) {
        const box = (await element.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
      }
      await expectNoPageScroll(page);
    });

    test('fin de salle : boutons visibles, le classement défile', async ({ page }) => {
      const roomCode = await createRoom(24);
      const owner = sockets[0];
      let connection: WebSocketRoute | undefined;
      await page.routeWebSocket(/socket\.io/, (ws) => {
        connection = ws;
        ws.connectToServer();
      });
      await remember(page, { roomCode, pseudo: 'Testeur' });
      await page.goto(`/client?roomCode=${roomCode}&pseudo=Testeur`);
      await expect(page.getByRole('button', { name: /BUZZ/ })).toBeVisible();
      await emit(owner, 'close_room', { roomCode });

      const dialog = page.getByRole('dialog');
      // Aucun bouton entouré à l'ouverture
      await expect(dialog).toBeFocused();
      await expect(dialog.getByRole('link', { name: /Instagram/ })).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole('button', { name: /accueil/ })).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole('list', { name: 'Podium' })).toBeInViewport({ ratio: 1 });
      // Les notifications masqueraient les boutons, y compris celles qui suivraient (ici, coupure réseau)
      await expect(page.locator('.Toastify__toast')).toHaveCount(0);
      await connection!.close();
      await page.waitForTimeout(1000);
      // Compte immédiat : `toHaveCount` attendrait qu'une notification disparaisse d'elle-même
      expect(await page.locator('.Toastify__toast').count()).toBe(0);

      const last = dialog.getByRole('row').last();
      await expect(last).not.toBeInViewport();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
    });

    test('accueil : tout tient sans défiler', async ({ page }) => {
      // Avec le premier du mois, ligne la plus haute possible
      await page.route('**/api/ranking*', (route) => route.fulfill({ json: [{ pseudo: 'Blah', score: 10 }] }));
      await page.goto('/');
      await page.locator('input[maxlength="5"]').fill(await createRoom(1));
      // Cas le plus haut : salle trouvée, donc les deux boutons
      await expect(page.getByRole('button', { name: /spectateur/ })).toBeVisible();
      await expect(page.getByRole('link', { name: /du mois/ })).toBeInViewport({ ratio: 1 });
      await expectNoPageScroll(page);
    });

    test('classement : la page tient, seule la liste défile', async ({ page }) => {
      const entries = Array.from({ length: 25 }, (_, i) => ({ pseudo: `Joueur ${i + 1}`, score: 250 - i }));
      await page.route('**/api/ranking*', (route) => route.fulfill({ json: entries }));
      await remember(page, { pseudo: 'Joueur 7' });
      const request = page.waitForRequest('**/api/ranking*');
      await page.goto('/classement');
      // Ouvert sur le mois en cours
      expect(new URL((await request).url()).searchParams.get('month')).toMatch(/^\d{2}$/);
      await expect(page.getByRole('list', { name: 'Podium' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Toi : 7e, à 1 point du 6e')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: '3', exact: true })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('cell', { name: 'Joueur 4', exact: true })).toBeInViewport({ ratio: 1 });
      await expectNoPageScroll(page);
    });
  });
}

test('accueil, grand Android avec toutes les barres : le logo reste visible', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 620 });
  await page.goto('/');
  await expect.poll(async () => (await page.locator('.home-view > img').boundingBox())?.height ?? 0).toBeGreaterThan(40);
});

test('joueur sur grand téléphone : le buzzer est centré', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  const roomCode = await createRoom();
  await remember(page, { roomCode, pseudo: 'Testeur' });
  await page.goto(`/client?roomCode=${roomCode}&pseudo=Testeur`);
  const buzzer = page.getByRole('button', { name: /BUZZ/ });
  await expect(page.getByText('En attente de la prochaine piste')).toBeVisible();

  await expect.poll(async () => {
    const info = (await page.getByText('Pseudo: Testeur').boundingBox())!;
    const bar = (await page.locator('.ranking-header').boundingBox())!;
    const box = (await buzzer.boundingBox())!;
    return Math.abs(box.y + box.height / 2 - (info.y + info.height + bar.y) / 2);
  }).toBeLessThan(30);
});

test('accueil : le QR code ne demande que le pseudo, « Entrée » rejoint la salle', async ({ page }) => {
  const roomCode = await createRoom();
  await page.goto(`/?room=${roomCode}`);
  await expect(page.getByRole('heading', { name: `Rejoindre la salle ${roomCode}` })).toBeVisible();
  await expect(page.getByText('Code de la salle :')).toBeHidden();

  await page.getByPlaceholder('30 caractères max').fill('Testeur');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/client\?roomCode=/);
});

test('accueil : un QR code périmé rend le champ du code', async ({ page }) => {
  await page.goto('/?room=ZZZZZ');
  await expect(page.getByText('Cette salle n\'existe pas')).toBeVisible();
  await expect(page.getByText('Code de la salle :')).toBeVisible();
});

test('accueil : serveur muet, le champ ne prétend pas que la salle n’existe pas', async ({ page }) => {
  await page.route('**/api/rooms/*/exists', (route) => route.abort());
  await page.goto('/?room=ABC12');
  await expect(page.getByText('Serveur injoignable')).toBeVisible();
  await expect(page.getByText('Cette salle n\'existe pas')).toBeHidden();
});

test('accueil, portable : admin connecté, « Créer une salle » visible sans défiler', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 657 });
  await remember(page, { adminToken: token });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Créer une salle' })).toBeInViewport({ ratio: 1 });

  // Le formulaire joueur tient sur une ligne tant qu'il n'est pas demandé
  await expect(page.getByPlaceholder('30 caractères max')).toBeHidden();
  await page.getByRole('button', { name: /Rejoindre une salle/ }).click();
  await expect(page.getByPlaceholder('30 caractères max')).toBeVisible();
});

test.describe('téléphone couché', () => {
  test.use({ viewport: { width: 750, height: 340 }, hasTouch: true, isMobile: true });

  test('joueur : le paysage est masqué', async ({ page }) => {
    const roomCode = await createRoom(1);
    await page.goto(`/client?roomCode=${roomCode}&pseudo=Testeur`);
    await expect(page.locator('.client-view')).toBeVisible();
    const veil = await page.locator('.client-view').evaluate((view) => getComputedStyle(view, '::after').content);
    expect(veil).toContain('portrait');
  });
});

const ADMIN_SCREENS = [
  ['portable', 1366, 657],
  ['tablette couchée', 1180, 746],
  ['tablette partagée', 640, 616],
  ['moitié de tablette', 507, 1000],
] as const;

for (const [name, width, height] of ADMIN_SCREENS) {
  test(`admin, ${name} : liste lisible et fermeture visible`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAdmin(page, 14);

    const list = await page.locator('.admin-container table').evaluate((table) => {
      let parent = table.parentElement!;
      while (!/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement!;
      return parent.clientHeight;
    });
    expect(list).toBeGreaterThanOrEqual(200);
    await expect(page.getByRole('button', { name: 'Fermer la salle' })).toBeInViewport({ ratio: 1 });
    await expectNoPageScroll(page);
  });
}

test('admin, portable : « Kick joueur » montre l’essentiel d’une salle sans défiler', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 657 });
  await openAdmin(page, 24);
  await page.getByRole('button', { name: 'Kick joueur' }).click();
  const rows = page.getByRole('dialog').locator('li');
  await expect(rows).toHaveCount(24);
  await expect(rows.nth(17)).toBeInViewport({ ratio: 1 });
});

test.describe('menu ☰', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('toute la ligne navigue et le menu se referme', async ({ page }) => {
    await page.goto('/classement');
    await page.getByRole('button', { name: 'Menu' }).tap();
    const item = page.getByRole('menuitem', { name: /Nouveautés/ });
    const box = (await item.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width - 8, box.y + box.height / 2);
    await expect(page).toHaveURL(/changelog/);
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
});

test('en-tête : aucun débordement, admin connecté avec « Ma salle »', async ({ page }) => {
  await remember(page, { adminToken: token, roomCode: 'ABCDE', pseudo: 'Testeur' });
  await page.goto('/classement');
  for (const width of [360, 768, 1023, 1180, 1199, 1200, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    expect((await overflow(page)).x, `largeur ${width}`).toBe(0);
  }
});

for (const [width, height] of [[1920, 1080], [1280, 720], [1024, 768]] as const) {
  test(`spectateur ${width}×${height} : tout le classement tient`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/spectator/${await createRoom()}`);
    // 11 joueurs puis « et N autres joueurs »
    const rows = page.locator('.spectator-view tbody tr');
    await expect(rows).toHaveCount(12);
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
    await expectNoPageScroll(page);
  });
}

test('spectateur sur projecteur : « ARTISTE » tient sur une ligne', async ({ page }) => {
  // Un morceau en cours demande un service de musique : le serveur socket est simulé
  await page.routeWebSocket(/socket\.io/, (ws) => {
    ws.send('0{"sid":"eio","upgrades":[],"pingInterval":100000,"pingTimeout":100000,"maxPayload":1000000}');
    ws.onMessage((message) => {
      if (message === '40') return ws.send('40{"sid":"sio"}');
      if (!String(message).includes('"join_as_spectator"')) return;
      ws.send('42' + JSON.stringify(['spectator_room_data', {
        roomCode: 'ABCDE', players: {}, options: { roomType: 'Titre/Artiste', musicProvider: 'spotify' },
        currentTrack: { id: 't1', artist: 'Artiste', title: 'Titre' }, artistFound: false, titleFound: false,
      }]));
    });
  });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/spectator/ABCDE');
  const label = page.getByText('ARTISTE', { exact: true });
  await expect(label).toBeVisible();
  const lines = await label.evaluate((span) => span.getBoundingClientRect().height / parseFloat(getComputedStyle(span).lineHeight));
  expect(lines).toBeLessThan(1.5);
});

test('accueil : le mot de passe est vérifié par le serveur', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /admin|patron|animateur/i }).first().click();
  const password = page.locator('input[type="password"]');
  await password.fill('faux');
  await password.press('Enter');
  await expect(page.getByText('Mot de passe incorrect')).toBeVisible();
  await password.fill('layout-tests');
  await password.press('Enter');
  await expect(page.getByRole('button', { name: 'Créer une salle' })).toBeVisible();
});

test('admin : un onglet joueur dans le même navigateur ne ferme pas sa session', async ({ page, context }) => {
  const connections: WebSocketRoute[] = [];
  await page.routeWebSocket(/socket\.io/, (ws) => {
    connections.push(ws);
    ws.connectToServer();
  });
  await openAdmin(page, 1);
  const roomCode = new URL(page.url()).searchParams.get('roomCode')!;
  const rows = page.locator('.admin-container tbody tr');

  const player = await context.newPage();
  await player.goto(`/?room=${roomCode}`);
  await player.getByPlaceholder('30 caractères max').fill('Testeur');
  await player.keyboard.press('Enter');
  await expect(rows).toHaveCount(2);

  // Après une coupure réseau, l'admin doit reprendre sa salle
  await connections[0].close();
  await expect.poll(() => connections.length).toBe(2);
  await emit(await connect(), 'join_room', { roomCode, pseudo: 'Retardataire' });
  await expect(rows).toHaveCount(3);
  await expect(page).toHaveURL(/\/admin-room/);
});

test('joueur : un autre téléphone ne reprend la place que si le premier ne répond plus', async ({ page, browser }) => {
  const roomCode = await createRoom(0);
  const url = `/client?roomCode=${roomCode}&pseudo=Equipe`;
  let silent = false;
  await page.routeWebSocket(/socket\.io/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => { if (!silent) server.send(message); });
  });
  await page.goto(url);
  await expect(page.getByRole('button', { name: /BUZZ/ })).toBeVisible();

  const second = await (await browser.newContext()).newPage();
  await second.goto(url);
  await expect(second.getByText('Ce pseudo est déjà pris').first()).toBeVisible();

  // Le premier téléphone ne répond plus, sans avoir fermé sa connexion
  silent = true;
  await second.reload();
  await expect(second.getByRole('button', { name: /BUZZ/ })).toBeVisible();
  await expect(page.getByText('Votre place a été reprise sur un autre téléphone.').first()).toBeVisible();
  await second.context().close();
});

test('admin : un jeton refusé par le serveur ramène à l’accueil', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await remember(page, { adminToken: 'admin_full.9999999999999.faux' });
  await page.goto('/admin-room');
  await expect(page).toHaveURL(/5199\/$/);
});

test('admin : annuler le verdict rouvre le jugement du même joueur', async ({ page }) => {
  const owner = await connect();
  const { roomCode } = await emit(owner, 'create_room', { token, roomType: 'Standard', saveRoom: false });
  const player = await connect();
  await emit(player, 'join_room', { roomCode, pseudo: 'Aline' });
  await remember(page, { adminToken: token });
  await page.goto(`/admin-room?roomCode=${roomCode}`);
  const row = page.getByRole('row', { name: /Aline/ });
  await expect(row).toBeVisible();

  await emit(player, 'buzz', { roomCode, clientTimestamp: Date.now() });
  const dialog = page.getByRole('dialog', { name: 'Buzz reçu' });
  await expect(dialog.getByText('Aline', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Mauvaise réponse' }).click();
  await page.getByRole('button', { name: 'Annuler le verdict' }).click();
  await expect(dialog.getByText('Aline', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Bonne réponse' }).click();
  await expect(row.getByRole('cell', { name: '10', exact: true })).toBeVisible();
});

test.describe('Modes de jeu', () => {
  // Serveur simulé : une vraie manche demanderait un lecteur de musique et les paroles en ligne
  const options = { roomType: 'Standard', lyricsGame: true, musicProvider: 'youtube' };
  const track = { artist: 'Les Testeurs', title: 'Une chanson au titre assez long', artworkUrl: '/default-album-art.png' };
  const gap = { phase: 'cut', before: 'Une ligne plutôt longue chantée juste avant la coupure du morceau', words: 9, remainingMs: 7000, running: false };
  const revealed = { ...gap, phase: 'revealed', answer: 'Neuf mots que tout le monde peut maintenant lire', remainingMs: 15000 };
  const lines = [{ timeMs: 5000, text: 'Première ligne' }, { timeMs: 10000, text: 'Ligne en cours' }, { timeMs: 15000, text: '', masked: 9 }];
  const simulate = (
    page: Page,
    round: object,
    event = 'lyrics_round',
    roomOptions: object = options,
    onConnect?: (send: (event: string, data: unknown) => void) => void,
    onSocketEvent?: (event: string, data: unknown) => void,
    readLyrics?: () => { lines: typeof lines; positionMs: number; playing?: boolean },
    onWhoGuess?: (data: object, reply: (result: { success?: boolean; error?: string }) => void) => void,
  ) => page.routeWebSocket(/socket\.io/, (ws) => {
    const send = (event: string, data: unknown) => ws.send('42' + JSON.stringify([event, data]));
    onConnect?.(send);
    const room = {
      roomCode: 'ABCDE', options: roomOptions, paused: false, adminPresent: true, artistFound: false, titleFound: false,
      // En mode de jeu, le serveur donne le morceau d'office
      currentTrack: { id: 't1', ...track },
      players: { p1: { pseudo: 'Testeur', score: 0, isAdmin: false, buzzed: false, disconnected: false } },
    };
    ws.send('0{"sid":"eio","upgrades":[],"pingInterval":100000,"pingTimeout":100000,"maxPayload":1000000}');
    ws.onMessage((raw) => {
      const message = String(raw);
      if (message === '40') return ws.send('40{"sid":"sio"}');
      const ack = /^42(\d+)/.exec(message)?.[1];
      if (onSocketEvent && message.startsWith('42')) {
        const [name, data] = JSON.parse(message.slice(2 + (ack?.length ?? 0)));
        onSocketEvent(name, data);
      }
      if (message.includes('"join_as_spectator"')) send('spectator_room_data', room);
      else if (message.includes('"spectator_lyrics"')) {
        const snapshot = readLyrics?.() ?? { lines, positionMs: 11000 };
        return ws.send(`43${ack}` + JSON.stringify([{
          lyrics: { synced: true, lines: snapshot.lines },
          playback: { positionMs: snapshot.positionMs, durationMs: 200000, playing: snapshot.playing ?? false },
        }]));
      } else if (message.includes('"who_guess"') && onWhoGuess) {
        const [, data] = JSON.parse(message.slice(2 + (ack?.length ?? 0)));
        return onWhoGuess(data, result => ws.send(`43${ack}` + JSON.stringify([result])));
      } else if (message.includes('"year_answer"') || message.includes('"who_guess"')) {
        return ws.send(`43${ack}` + JSON.stringify([{ success: true }]));
      } else if (message.includes('"join_room"')) ws.send(`43${ack}` + JSON.stringify([room]));
      else return;
      send(event, round);
    });
  });

  for (const [name, width, height] of PHONES) {
    test(`joueur, ${name} : les trous tiennent au-dessus du classement`, async ({ page }) => {
      await simulate(page, gap);
      await page.setViewportSize({ width, height });
      await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
      const words = page.getByRole('img', { name: '9 mots à trouver' });
      await expect(words).toBeVisible();
      await expect(page.getByRole('timer', { name: '7 secondes' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: /BUZZ/ })).toBeEnabled();
      const bar = (await page.locator('.ranking-header').boundingBox())!;
      const box = (await words.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
      await expectNoPageScroll(page);
    });
  }

  test('joueur : le buzzer attend la coupure', async ({ page }) => {
    await simulate(page, { phase: 'playing' });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    await expect(page.getByText('Attends la coupure')).toBeVisible();
    for (const text of [track.artist, track.title]) await expect(page.getByText(text)).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(/manquant/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /BUZZ/ })).toBeDisabled();
  });

  for (const [width, height] of [[1024, 768], [1920, 1080]]) {
    test(`spectateur ${width}×${height} : la ligne à trous est entière`, async ({ page }) => {
      await simulate(page, gap);
      await page.setViewportSize({ width, height });
      await page.goto('/spectator/ABCDE');
      const timer = page.getByRole('timer', { name: '7 secondes' });
      await expect(timer).toBeInViewport({ ratio: 1 });
      expect((await timer.boundingBox())!.height).toBeGreaterThan(height * 0.18);
      await expect(page.getByText(gap.before)).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('img', { name: '9 mots à trouver' })).toBeInViewport({ ratio: 1 });
      // Titre et artiste sont donnés d'office, y compris pendant le compte à rebours
      for (const text of [track.artist, track.title]) await expect(page.getByText(text)).toBeInViewport({ ratio: 1 });
      await expectNoPageScroll(page);
    });
  }

  test('la réponse dévoilée remplace les trous et le compteur', async ({ page }) => {
    await simulate(page, revealed);
    for (const url of ['/client?roomCode=ABCDE&pseudo=Testeur', '/spectator/ABCDE']) {
      await page.goto(url);
      await expect(page.getByText(revealed.answer)).toBeVisible();
      await expect(page.getByRole('timer')).toHaveCount(0);
    }
  });

  test('spectateur : les paroles défilent, la ligne à deviner reste masquée', async ({ page }) => {
    await simulate(page, { phase: 'playing' });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/spectator/ABCDE');
    await expect(page.getByText(track.title)).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Ligne en cours')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('img', { name: '9 mots à trouver' })).toBeInViewport({ ratio: 1 });
    await expectNoPageScroll(page);
  });

  test('spectateur : le karaoké continue en pause, puis masque le passage suivant', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    let snapshot = { lines, positionMs: 11_000 };
    await simulate(page, { phase: 'playing' }, 'lyrics_round', options, emit => { send = emit; }, undefined, () => snapshot);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/spectator/ABCDE');
    await expect(page.getByRole('img', { name: '9 mots à trouver' })).toBeVisible();

    snapshot = {
      lines: [...lines.slice(0, 2), { timeMs: 15_000, text: 'Une ligne chantée pendant la pause' }],
      positionMs: 15_500,
    };
    send('game_paused', { paused: true });
    send('lyrics_round', { phase: 'listening' });
    await expect(page.getByText('Une ligne chantée pendant la pause')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('img', { name: '9 mots à trouver' })).toHaveCount(0);

    snapshot = { lines: [...snapshot.lines, { timeMs: 21_000, text: '', masked: 8 }], positionMs: 20_750 };
    send('game_paused', { paused: false });
    send('lyrics_round', { phase: 'playing' });
    await expect(page.getByRole('img', { name: '8 mots à trouver' })).toBeInViewport({ ratio: 1 });
  });

  test('spectateur : le mot en cours se fige dès la pause du lecteur', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    let requests = 0;
    const word = { timeMs: 10_000, endMs: 14_000, text: 'Chant' };
    let snapshot = { lines: [{ timeMs: word.timeMs, text: word.text, words: [word] }], positionMs: 10_500, playing: true };
    await page.clock.install();
    await simulate(page, { phase: 'playing' }, 'lyrics_round', options, emit => { send = emit; },
      event => { if (event === 'spectator_lyrics') requests++; }, () => snapshot);
    await page.goto('/spectator/ABCDE');
    const sung = page.getByText('Chant', { exact: true });
    await expect(sung).toBeVisible();
    const beforePause = requests;
    const playback = { trackId: 't1', positionMs: 11_000, durationMs: 200_000 };
    send('music_playback', { ...playback, playing: false });
    await expect(sung).toHaveAttribute('style', '--sung: 25%;');
    expect(requests).toBe(beforePause);

    snapshot = { ...snapshot, positionMs: playback.positionMs, playing: false };
    await page.clock.fastForward(2_500);
    await expect(sung).toHaveAttribute('style', '--sung: 25%;');

    const beforeResume = requests;
    send('music_playback', { ...playback, playing: true });
    await expect(sung).not.toHaveAttribute('style', '--sung: 25%;');
    expect(requests).toBe(beforeResume);
  });

  test('admin : la réponse et ses commandes tiennent sur téléphone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 690 });
    await remember(page, { adminToken: token });
    await simulate(page, { ...gap, answer: 'Neuf mots que seul l’admin peut lire ici même', cutAtMs: 42000, leadMs: 200, hasPrevious: true, hasNext: true });
    await page.goto('/admin-room?roomCode=ABCDE');
    await expect(page.getByText('Neuf mots que seul')).toBeInViewport({ ratio: 1 });
    for (const name of ['Passage précédent', 'Passage suivant', 'Révéler', 'Couper plus tôt']) {
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
    await expect(page.getByRole('button', { name: 'Fermer la salle' })).toBeInViewport({ ratio: 1 });
    expect((await overflow(page)).x).toBe(0);
  });

  test('Finis les paroles, admin : Pause rend le son et Reprendre attend la prochaine coupure', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    const pauses: unknown[] = [];
    await remember(page, { adminToken: token });
    await page.route(/\/api\/spotify\/(status|pause|play)\/ABCDE$/, route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type' },
      json: { success: true, connected: true },
    }));
    await simulate(page, gap, 'lyrics_round', { ...options, musicProvider: 'spotify' },
      emit => { send = emit; },
      (name, data) => { if (name === 'pause_game') pauses.push(data); });
    await page.goto('/admin-room?roomCode=ABCDE');
    await expect(page.getByRole('button', { name: 'Piste suivante' })).toBeEnabled();

    const cut = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/spotify/pause/ABCDE'));
    send('lyrics_cut', {});
    await cut;
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect.poll(() => pauses).toEqual([{ roomCode: 'ABCDE', pause: true }]);

    const play = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/spotify/play/ABCDE'));
    send('game_paused', { paused: true });
    send('lyrics_round', { phase: 'listening' });
    send('lyrics_continue', { resume: true });
    await play;
    await expect(page.getByText('Jeu en pause. La musique continue.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Révéler', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Reprendre', exact: true }).click();
    await expect.poll(() => pauses.at(-1)).toEqual({ roomCode: 'ABCDE', pause: false });
    send('game_paused', { paused: false });
    send('lyrics_round', { phase: 'playing', cutAtMs: 55_000 });
    await expect(page.getByText('Coupure à 0:55')).toBeVisible();
  });

  const yearOptions = { roomType: 'Standard', yearGame: true, musicProvider: 'youtube' };
  const yearPlaying = { id: 'round-1', startYear: 1972, phase: 'playing', totalMs: 15000, remainingMs: 9000, running: false };
  const yearRevealed = {
    ...yearPlaying, phase: 'revealed', year: 1984,
    results: [{ pseudo: 'Testeur', year: 1984, points: 10 }, { pseudo: 'Un pseudo de trente caractères', year: 1983, points: 9 }, { pseudo: 'Zoé', year: 1980, points: 6 }],
  };

  for (const [name, width, height] of PHONES) {
    test(`« Quelle année ? », ${name} : le choix tient au-dessus du classement`, async ({ page }) => {
      await simulate(page, yearPlaying, 'year_round', yearOptions);
      await page.setViewportSize({ width, height });
      await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
      await expect(page.getByRole('timer', { name: '9 secondes' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: /BUZZ/ })).toHaveCount(0);
      await page.getByRole('slider').fill('1983');
      await page.getByRole('button', { name: 'Une année plus tard' }).click();
      await expect(page.getByText('1984', { exact: true })).toBeInViewport({ ratio: 1 });
      const confirmation = page.getByText('Réponse enregistrée · 1984');
      await expect(confirmation).toBeInViewport({ ratio: 1 });
      const bar = (await page.locator('.ranking-header').boundingBox())!;
      const box = (await confirmation.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
      // La carte du morceau tient elle aussi au-dessus du classement
      const title = (await page.getByText(track.title).boundingBox())!;
      expect(title.y + title.height).toBeLessThanOrEqual(bar.y);
      await expectNoPageScroll(page);
    });
  }

  test('« Quelle année ? » : le curseur joue directement l’année affichée', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    const answers: { roundId: string; year: number }[] = [];
    await simulate(page, yearPlaying, 'year_round', yearOptions, emit => { send = emit; }, (name, data) => {
      if (name === 'year_answer') answers.push(data as { roundId: string; year: number });
    });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    const slider = page.getByRole('slider');
    await expect(slider).toHaveValue('1972');
    await expect(page.getByRole('button', { name: /Je choisis|Valider/ })).toHaveCount(0);
    await slider.dispatchEvent('pointerup', { pointerType: 'touch' });
    expect(answers).toEqual([]);
    await slider.fill('1984');
    await expect(page.getByText('Réponse enregistrée · 1984')).toBeVisible();
    expect(answers).toMatchObject([{ roundId: 'round-1', year: 1984 }]);

    send('year_round', { ...yearPlaying, id: 'round-2', startYear: 1984 });
    await expect(slider).toHaveValue('1984');
    await expect(page.getByText('L’année affichée compte au gong')).toBeVisible();
    send('year_round', {
      ...yearRevealed, id: 'round-2', startYear: 1984,
      results: [{ pseudo: 'Testeur', year: 1984, points: 10 }],
    });
    await expect(page.getByText('Ta réponse : 1984 · +10 points')).toBeVisible();
    expect(answers).toHaveLength(1);

    send('year_round', { ...yearPlaying, id: 'round-3', mine: 1973 });
    await expect(slider).toHaveValue('1973');
    send('year_round', { ...yearPlaying, id: 'round-3', remainingMs: 8_000 });
    await expect(page.getByRole('timer', { name: '8 secondes' })).toBeVisible();
    await expect(slider).toHaveValue('1973');
    expect(answers).toHaveLength(1);
  });

  test('« Quelle année ? » : le choix est centré à l’écran, comme le buzzer', async ({ page }) => {
    await simulate(page, yearPlaying, 'year_round', yearOptions);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    await expect(page.getByRole('slider')).toHaveValue('1972');
    const card = page.getByRole('slider').locator('xpath=../..');
    await expect.poll(async () => {
      const box = await card.boundingBox();
      return box ? Math.abs(box.y + box.height / 2 - 400) : Infinity;
    }).toBeLessThanOrEqual(24);
  });

  for (const [width, height] of [[1024, 768], [1920, 1080]]) {
    test(`« Quelle année ? », spectateur ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await simulate(page, yearPlaying, 'year_round', yearOptions);
      await page.goto('/spectator/ABCDE');
      await expect(page.getByRole('timer', { name: '9 secondes' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('De quelle année ?')).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Ligne en cours')).toBeInViewport({ ratio: 1 });
      for (const text of [track.artist, track.title]) await expect(page.getByText(text)).toBeInViewport({ ratio: 1 });
      expect((await page.getByRole('timer').boundingBox())!.height).toBeGreaterThan(height * 0.12);
      await expectNoPageScroll(page);
    });
  }

  test('« Quelle année ? » : le résultat s’affiche partout', async ({ page }) => {
    await simulate(page, yearRevealed, 'year_round', { ...yearOptions, lyricsEnabled: false });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    await expect(page.getByText('Ta réponse : 1984 · +10 points')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/spectator/ABCDE');
    await expect(page.getByRole('region', { name: 'Résultat de la manche' })).toHaveCount(0);
    await expect(page.getByText('1984', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Zoé · 1980 · +6')).toHaveCount(0);
    await expect(page.getByText('Ligne en cours')).toHaveCount(0);
    await expectNoPageScroll(page);
  });

  test('« Quelle année ? » : révélation plein écran, puis résultat et paroles sur la scène', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.clock.install();
    await simulate(page, yearPlaying, 'year_round', yearOptions, emit => { send = emit; });
    await page.goto('/spectator/ABCDE');
    await expect(page.getByRole('timer')).toBeVisible();
    const lyrics = page.getByText('Ligne en cours');
    await expect(lyrics).toBeInViewport({ ratio: 1 });

    const overlay = page.getByRole('region', { name: 'Résultat de la manche' });
    await expect(overlay).toHaveCount(0);
    send('year_round', yearRevealed);
    await expect(overlay.getByRole('status')).toHaveText('L’année du morceau est 1984.');
    await expect(overlay.getByRole('heading', { name: 'Quelle année ?' })).toBeInViewport({ ratio: 1 });
    await expect(overlay.getByText('1 réponse exacte')).toHaveCSS('animation-delay', '3.36s');
    await expect(overlay.getByText('Zoé')).toHaveCount(0);
    await expectNoPageScroll(page);

    await page.clock.fastForward(7_000);
    await expect(overlay).toHaveCount(0);
    const year = page.getByText('1984', { exact: true });
    const cover = page.getByRole('img', { name: 'Jaquette du morceau' });
    for (const element of [year, cover, page.getByText(track.artist), page.getByText(track.title), lyrics]) {
      await expect(element).toBeInViewport({ ratio: 1 });
    }
    const coverBox = (await cover.boundingBox())!;
    expect(coverBox.height).toBeGreaterThan(100);
    expect((await year.boundingBox())!.x).toBeGreaterThan(coverBox.x + coverBox.width);
    await expectNoPageScroll(page);
    send('year_round', { ...yearRevealed, year: 1985 });
    await expect(page.getByText('1985', { exact: true })).toBeVisible();
    await expect(overlay).toHaveCount(0);
  });

  test('« Quelle année ? » : la révélation tient sur téléphone et laisse la place à la piste suivante', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    await page.setViewportSize({ width: 360, height: 548 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await simulate(page, yearPlaying, 'year_round', yearOptions, emit => { send = emit; });
    await page.goto('/spectator/ABCDE');
    await expect(page.getByRole('timer')).toBeVisible();

    send('year_round', yearRevealed);
    const overlay = page.getByRole('region', { name: 'Résultat de la manche' });
    await expect(overlay.getByRole('heading', { name: 'Quelle année ?' })).toBeInViewport({ ratio: 1 });
    await expect(overlay).toHaveCSS('animation-name', 'none');
    send('year_round', { ...yearRevealed, results: yearRevealed.results.slice(1) });
    await expect(overlay.getByText('Meilleure estimation à 1 an')).toBeInViewport({ ratio: 1 });
    send('year_round', { ...yearRevealed, results: [] });
    await expect(overlay.getByText('Aucune réponse')).toBeInViewport({ ratio: 1 });
    send('music_track_changed', { track: { ...track, id: 't2' } });
    await expect(page.getByText('Préparez-vous !')).toBeVisible();
    await expect(overlay).toHaveCount(0);
  });

  test('« Quelle année ? » : « Ta réponse » est verte si exacte, ambre avec des points, rouge sans', async ({ page }) => {
    for (const [year, points, colour] of [[1984, 10, /text-success/], [1981, 7, /text-\[#d97706\]/], [1960, 0, /text-danger/]] as const) {
      const other = await page.context().newPage();
      await simulate(other, { ...yearRevealed, results: [{ pseudo: 'Testeur', year, points }] }, 'year_round', yearOptions);
      await other.setViewportSize({ width: 390, height: 844 });
      await other.goto('/client?roomCode=ABCDE&pseudo=Testeur');
      await expect(other.getByText(`Ta réponse : ${year}`)).toHaveClass(colour);
      await other.close();
    }
  });

  test('« Quelle année ? », admin : l’année et ses commandes tiennent sur téléphone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 690 });
    await remember(page, { adminToken: token });
    await simulate(page, { ...yearPlaying, year: 1984, doubtful: true, yearSources: { spotify: 2011, itunes: 1984 } }, 'year_round', yearOptions);
    await page.goto('/admin-room?roomCode=ABCDE');
    await expect(page.getByLabel('Année du morceau')).toHaveValue('1984');
    await expect(page.getByText('Spotify 2011')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('iTunes 1984')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('à vérifier')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Wikipédia' })).toHaveAttribute('href', 'https://en.wikipedia.org/w/index.php?search=Une+chanson+au+titre+assez+long+Les+Testeurs&fulltext=1');
    for (const name of ['Corriger', 'Révéler', 'Fermer la salle']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    expect((await overflow(page)).x).toBe(0);
  });

  test('« Quelle année ? », admin : Wikipédia ouvre le bon morceau ou les résultats de recherche', async ({ page, context }) => {
    let send: (event: string, data: unknown) => void;
    await remember(page, { adminToken: token });
    await simulate(page, yearPlaying, 'year_round', yearOptions, emit => { send = emit; });
    await context.route('https://en.wikipedia.org/**', route => route.fulfill({ body: 'Wikipédia' }));
    const article = {
      ns: 0, pageid: 42, title: 'Nuit - Lumière (Suite) (song)',
      extract: 'Nuit - Lumière (Suite) is a song recorded by the French group Les Testeurs.',
    };
    let pages: Array<typeof article & { pageprops?: { disambiguation: string } }> = [article];
    await context.route('https://en.wikipedia.org/w/api.php?**', route => {
      const requestUrl = new URL(route.request().url());
      expect(requestUrl.searchParams.get('gsrsearch')).toBe('intitle:"Nuit - Lumière (Suite)" "Les Testeurs"');
      return route.fulfill({ json: { query: { pages } }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.goto('/admin-room?roomCode=ABCDE');
    const wiki = page.getByRole('link', { name: 'Wikipédia' });
    await expect(wiki).toBeVisible();

    send('music_track_changed', { track: { ...track, id: 't2', title: 'Les Testeurs – Nuit - Lumière (Suite) - Remastered 2011' } });
    const searchUrl = 'https://en.wikipedia.org/w/index.php?search=Nuit+-+Lumi%C3%A8re+%28Suite%29+Les+Testeurs&fulltext=1';
    await expect(wiki).toHaveAttribute('href', searchUrl);
    const [articleTab] = await Promise.all([page.waitForEvent('popup'), wiki.click()]);
    await articleTab.waitForURL('https://en.wikipedia.org/w/index.php?curid=42');
    expect(await articleTab.evaluate(() => window.opener)).toBeNull();
    await articleTab.close();

    pages = [
      { ...article, extract: 'Nuit - Lumière (Suite) is a song by a different artist. Les Testeurs covered it.' },
      { ...article, pageid: 43, pageprops: { disambiguation: '' } },
    ];
    const [searchTab] = await Promise.all([page.waitForEvent('popup'), wiki.click()]);
    await searchTab.waitForURL(searchUrl);
    await searchTab.close();

    send('music_track_changed', { track: { ...track, id: 't3', title: undefined } });
    await expect(wiki).toHaveCount(0);
  });

  test('« Quelle année ? », admin : peut rester sur le morceau ou avancer après la révélation', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    const commands: [string, unknown][] = [];
    await remember(page, { adminToken: token });
    await page.route(/\/api\/spotify\/(status|mute|next)\/ABCDE$/, route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type' },
      json: { success: true, connected: true },
    }));
    await simulate(page, yearPlaying, 'year_round', { ...yearOptions, musicProvider: 'spotify' },
      emit => { send = emit; },
      (name, data) => { if (name === 'year_next' || name === 'year_stay') commands.push([name, data]); });
    await page.goto('/admin-room?roomCode=ABCDE');
    await expect(page.getByRole('button', { name: 'Piste suivante' })).toBeEnabled();

    send('year_round', { ...yearRevealed, remainingMs: 15_000, running: false });
    await expect(page.getByText('Suivant dans 15 s · en pause')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Enchaîner automatiquement' })).toBeChecked();
    await page.getByRole('button', { name: 'Rester', exact: true }).click();
    await expect.poll(() => commands).toEqual([['year_stay', { roomCode: 'ABCDE', roundId: yearPlaying.id }]]);
    send('year_round', { ...yearRevealed, remainingMs: undefined });
    await expect(page.getByRole('button', { name: 'Rester', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Suivant', exact: true }).click();
    await expect.poll(() => commands.at(-1)).toEqual(['year_next', { roomCode: 'ABCDE', roundId: yearPlaying.id }]);
    const advance = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/api/spotify/next/ABCDE'));
    send('year_next', { roundId: yearPlaying.id });
    await advance;
  });

  test('« Quelle année ? », admin : peut relancer un changement de piste bloqué', async ({ page }) => {
    let send: (event: string, data: unknown) => void;
    let attempts = 0;
    await page.clock.install();
    await remember(page, { adminToken: token });
    await page.route(/\/api\/spotify\/(status|mute|unmute|next)\/ABCDE$/, route => {
      const next = new URL(route.request().url()).pathname.includes('/next/');
      const refused = next && ++attempts === 1;
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type' },
        json: refused ? { success: false, message: 'Aucun appareil actif.' } : { success: true, connected: true },
      });
    });
    await simulate(page, yearRevealed, 'year_round', { ...yearOptions, musicProvider: 'spotify' }, emit => { send = emit; });
    await page.goto('/admin-room?roomCode=ABCDE');
    await expect(page.getByRole('button', { name: 'Piste suivante' })).toBeEnabled();

    send('year_next', { roundId: yearRevealed.id });
    await expect(page.getByText('Aucun appareil actif.')).toBeVisible();
    const retry = page.getByRole('button', { name: 'Réessayer' });
    await retry.click();
    await expect.poll(() => attempts).toBe(2);
    await page.clock.runFor(100);
    await page.clock.fastForward(9_000);
    await expect(page.getByText('La piste suivante n’a pas démarré.')).toBeVisible();
    await retry.click();
    await expect.poll(() => attempts).toBe(3);

    send('spotify_track_changed', { track: { ...track, id: 'suivante' } });
    await expect(page.getByText('Changement de piste…')).toHaveCount(0);
    await page.clock.fastForward(9_000);
    await expect(retry).toHaveCount(0);
  });

  const whoOptions = { roomType: 'Standard', whoGame: true, musicProvider: 'spotify' };
  const names = ['Jean-Christophe-le-Magnifique', ...Array.from({ length: 13 }, (_, i) => `Joueur ${i + 2}`)];
  const found = { id: 's1', artist: 'Les Testeurs', title: 'Une chanson au titre assez long pour déborder', artworkUrl: '/default-album-art.png' };
  const whoPicking = {
    id: 1, phase: 'picking', round: 2, rounds: 3, number: 0, total: 0, answered: 0, ready: names, expected: 15, totalMs: 60000, remainingMs: 42000, running: false,
    // Aussi longs que le permet la liste
    themes: ['Quand tes parents débarquent au mauvais moment', 'Quand tu te réveilles avec un rein en moins', 'Coincé dans l’ascenseur avec ton patron', 'Sur les toilettes'],
  };
  const whoLobby = { id: 0, phase: 'lobby', round: 1, rounds: 3, number: 0, total: 0, answered: 0, ready: [], themes: [] };
  const whoGuessing = { ...whoPicking, phase: 'guessing', number: 3, total: 14, track: found, totalMs: 30000, remainingMs: 21000, running: false };
  const whoFinished = { ...whoGuessing, phase: 'finished', remainingMs: undefined, ranking: [...names.slice(0, 2), 'Testeur'].map((pseudo, i) => ({ pseudo, score: i < 2 ? 12 : 1 })) };
  const whoRevealed = {
    ...whoGuessing, phase: 'revealed', totalMs: 15000, remainingMs: 11000, answer: { who: names[0], theme: whoPicking.themes[0] },
    results: [{ pseudo: 'Testeur', points: 2 }, ...names.slice(1).map(pseudo => ({ pseudo, points: 1 }))],
  };

  for (const [name, width, height] of PHONES) {
    test(`« Qui a mis ça ? », ${name} : tout reste atteignable`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      let send: (event: string, data: unknown) => void;
      await simulate(page, whoPicking, 'who_round', whoOptions, emit => { send = emit; });
      await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
      await expect(page.getByRole('button', { name: /BUZZ/ })).toHaveCount(0);
      await page.getByRole('button', { name: whoPicking.themes[0] }).click();
      await expect(page.getByRole('button', { name: whoPicking.themes[0] })).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: 'Chercher un morceau' }).click();
      // Le clavier du téléphone couvre plus de la moitié basse de l'écran
      const search = page.getByRole('searchbox');
      await expect(page.getByRole('dialog').getByRole('timer', { name: '42 secondes' })).toBeInViewport({ ratio: 1 });
      await expect(search).toBeFocused();
      const field = (await search.boundingBox())!;
      expect(field.y).toBeGreaterThanOrEqual(0);
      expect(field.y + field.height).toBeLessThan(height * 0.3);
      await expect(page.getByRole('button', { name: 'D’autres idées' })).toBeInViewport({ ratio: 1 });
      await expectNoPageScroll(page);

      send('who_round', whoGuessing);
      await expect(page.getByRole('timer', { name: '21 secondes' })).toBeVisible();
      const players = page.getByRole('group', { name: 'Qui a mis ça ?' });
      const filter = players.getByRole('searchbox', { name: 'Filtrer les joueurs' });
      const theme = page.getByRole('button', { name: whoPicking.themes[3], exact: true });
      await expect(filter).toBeInViewport({ ratio: 1 });
      await expect(theme).toBeInViewport({ ratio: 1 });
      await filter.fill(names[13]);
      const player = players.getByRole('button', { name: names[13], exact: true });
      await player.click();
      await expect(player).toHaveAttribute('aria-pressed', 'true');
      await theme.click();
      await expect(theme).toHaveAttribute('aria-pressed', 'true');
      await expectNoPageScroll(page);

      send('who_round', whoRevealed);
      await expect(page.getByText('+2 points')).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('La suite dans 11 s')).toBeInViewport({ ratio: 1 });
      send('who_round', whoFinished);
      await expect(page.getByText('3e', { exact: true })).toBeInViewport({ ratio: 1 });
      send('who_round', whoLobby);
      await expect(page.getByText('Tu es dans la partie')).toBeInViewport({ ratio: 1 });
      await expectNoPageScroll(page);
    });
  }

  test('« Qui a mis ça ? », client : six candidats pour 30 joueurs sur un petit écran', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 548 });
    const author = 'Éloïse-des-Très-Longs-Pseudos2';
    const similarName = 'Éloïse-des-Très-Longs-Pseudos3';
    const longName = 'W'.repeat(30);
    expect([author, similarName, longName].map(name => name.length)).toEqual([30, 30, 30]);
    const roster = ['Testeur', ...Array.from({ length: 26 }, (_, index) => `Joueur ${index + 2}`), longName, similarName, author];
    const shortlist = [author, similarName, roster[1], roster[2], roster[3], longName];
    const playerData = Object.fromEntries(roster.map((pseudo, index) => [`p${index + 1}`, {
      pseudo, score: 30 - index, isAdmin: false, buzzed: false, disconnected: false,
    }]));
    const picking = { ...whoPicking, ready: roster, expected: roster.length };
    const guessing = { ...whoGuessing, ready: roster, candidates: shortlist, total: roster.length, answered: roster.length };
    const theme = whoPicking.themes[3];
    const answers: unknown[] = [];
    let send: (event: string, data: unknown) => void;
    await simulate(page, picking, 'who_round', whoOptions, emit => { send = emit; },
      (event, data) => { if (event === 'who_guess') answers.push(data); });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    const ranking = page.locator('.ranking-header');
    await expect(ranking).toBeVisible();
    send('update_players', playerData);
    await expect(ranking).toContainText('Rang: 1 / 30');
    await ranking.click();
    await expect(page.getByRole('row', { name: /Joueur 2 29/ })).toBeInViewport();

    send('who_round', guessing);
    const candidates = page.getByRole('group', { name: 'Qui a mis ça ?' });
    const themes = page.getByRole('group', { name: 'Pour quel thème ?' });
    const themeChoice = themes.getByRole('button', { name: theme, exact: true });
    await expect(page.getByRole('timer', { name: '21 secondes' })).toBeInViewport({ ratio: 1 });
    await expect(candidates.getByRole('button')).toHaveCount(6);
    for (const name of shortlist) await expect(candidates.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    for (const name of whoPicking.themes) await expect(themes.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => {
      const bounds = (await themes.boundingBox())!;
      return bounds.y + bounds.height - (await ranking.boundingBox())!.y;
    }).toBeLessThanOrEqual(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(candidates.getByRole('button', { name: roster[4], exact: true })).toHaveCount(0);
    const longChoice = candidates.getByRole('button', { name: longName, exact: true });
    expect(await longChoice.evaluate(button => button.scrollWidth - button.clientWidth)).toBe(0);
    await longChoice.click();
    await expect(longChoice).toHaveAttribute('aria-pressed', 'true');
    const selected = candidates.getByRole('button', { name: author, exact: true });
    await selected.click();
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    await themeChoice.click();
    await expect(themeChoice).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => answers).toEqual([
      { roomCode: 'ABCDE', roundId: guessing.id, number: guessing.number, who: longName },
      { roomCode: 'ABCDE', roundId: guessing.id, number: guessing.number, who: author },
      { roomCode: 'ABCDE', roundId: guessing.id, number: guessing.number, theme },
    ]);
    send('who_round', {
      ...guessing, phase: 'revealed', totalMs: 15000, remainingMs: 11000,
      answer: { who: author, theme },
      results: roster.filter(pseudo => pseudo !== author).map(pseudo => ({ pseudo, points: pseudo === 'Testeur' ? 2 : 1 })),
    });
    await expect(candidates).toHaveCount(0);
    await expect(page.getByText(author, { exact: true }).first()).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('+2 points', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('La suite dans 11 s')).toBeInViewport({ ratio: 1 });
    await expectNoPageScroll(page);
  });

  test('« Qui a mis ça ? », client : accuse réception du joueur et du thème indépendamment', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 548 });
    const [first, second, third] = names;
    const [theme] = whoPicking.themes;
    const guessing = { ...whoGuessing, candidates: [first, second, third] };
    let send: (event: string, data: unknown) => void;
    const votes: { data: object; reply: (result: { success?: boolean; error?: string }) => void }[] = [];
    await simulate(page, guessing, 'who_round', whoOptions, emit => { send = emit; }, undefined, undefined,
      (data, reply) => votes.push({ data, reply }));
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    const players = page.getByRole('group', { name: 'Qui a mis ça ?' });
    const playerStatus = page.getByRole('status', { name: 'État du choix du joueur' });
    const themeStatus = page.getByRole('status', { name: 'État du choix du thème' });
    const playerButton = (name: string) => players.getByRole('button', { name, exact: true });
    const themeChoice = page.getByRole('button', { name: theme, exact: true });

    await playerButton(first).click();
    await expect(playerStatus).toHaveText('Envoi…');
    await themeChoice.click();
    await expect(themeStatus).toHaveText('Envoi…');
    await expect.poll(() => votes.map(vote => vote.data)).toEqual([
      { roomCode: 'ABCDE', roundId: guessing.id, number: guessing.number, who: first },
      { roomCode: 'ABCDE', roundId: guessing.id, number: guessing.number, theme },
    ]);
    votes[1].reply({ success: true });
    await expect(themeStatus).toHaveText('Enregistré');
    await expect(playerStatus).toHaveText('Envoi…');

    await playerButton(second).click();
    await expect.poll(() => votes.length).toBe(3);
    votes[0].reply({ success: true });
    await expect(playerStatus).toHaveText('Envoi…');
    await expect(playerButton(second)).toHaveAttribute('aria-pressed', 'true');
    votes[2].reply({ error: 'Le serveur a refusé ce choix.' });
    await expect(playerStatus).toHaveText('Non confirmé');
    await expect(playerButton(first)).toHaveAttribute('aria-pressed', 'true');
    await expect(playerButton(second)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('alert')).toContainText('Le serveur a refusé ce choix.');
    await expect(themeStatus).toHaveText('Enregistré');

    await playerButton(second).click();
    await playerButton(third).click();
    await expect.poll(() => votes.length).toBe(5);
    votes[4].reply({ success: true });
    votes[3].reply({ success: true });
    await expect(playerStatus).toHaveText('Enregistré');
    await expect(playerButton(third)).toHaveAttribute('aria-pressed', 'true');

    // Une reprise privée restitue ce qui est enregistré, même si les snapshots publics continuent.
    send('who_round', { ...guessing, mine: { guess: { who: second, theme } } });
    send('who_round', { ...guessing, answered: 12 });
    await expect(playerStatus).toHaveText('Enregistré');
    await expect(playerButton(second)).toHaveAttribute('aria-pressed', 'true');
    await expect(themeStatus).toHaveText('Enregistré');
    await expectNoPageScroll(page);
  });

  test('« Qui a mis ça ? », client : le bloc est centré entre la salle et le classement sur mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    let send: (event: string, data: unknown) => void;
    await simulate(page, { ...whoGuessing, candidates: names.slice(0, 6) }, 'who_round', whoOptions, emit => { send = emit; });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    const card = page.getByRole('region', { name: 'Qui a mis ça ?', exact: true });
    const expectCentered = async () => {
      await expect.poll(() => card.evaluate(element => {
        const box = element.getBoundingClientRect();
        const top = element.previousElementSibling!.getBoundingClientRect().top;
        const bottom = document.querySelector('.ranking-header')!.parentElement!.getBoundingClientRect().top;
        return Math.max(Math.abs((top + bottom) / 2 - (box.top + box.bottom) / 2), Math.abs(innerWidth / 2 - (box.left + box.right) / 2));
      })).toBeLessThanOrEqual(3);
    };
    await expect(card.getByRole('timer', { name: '21 secondes' })).toBeVisible();
    await expectCentered();
    send('who_round', whoRevealed);
    await expect(card.getByText('+2 points', { exact: true })).toBeVisible();
    await expectCentered();
  });

  test('« Qui a mis ça ? » : chercher, choisir, puis changer d’avis', async ({ page }) => {
    const searches: string[] = [];
    const playlist = { id: 'p1', name: 'Désigné coupable, et autres chansons au nom très long' };
    const playlists: Record<string, object> = {
      coupable: { playlist, playlistFirst: true },
      testeurs: { playlist },
      cassée: { playlist: { id: 'illisible', name: 'Cassée' }, playlistFirst: true },
    };
    await page.routeWebSocket(/socket\.io/, (ws) => {
      ws.send('0{"sid":"eio","upgrades":[],"pingInterval":100000,"pingTimeout":100000,"maxPayload":1000000}');
      ws.onMessage((raw) => {
        const message = String(raw);
        if (message === '40') return ws.send('40{"sid":"sio"}');
        const answer = (data: object) => ws.send(`43${/^42(\d+)/.exec(message)?.[1]}` + JSON.stringify([data]));
        if (message.includes('"join_room"')) {
          answer({ roomCode: 'ABCDE', options: whoOptions, paused: false, adminPresent: true, currentTrack: null, players: { p1: { pseudo: 'Testeur', score: 0, isAdmin: false } } });
          ws.send('42' + JSON.stringify(['who_round', { ...whoPicking, ready: [] }]));
        } else if (message.includes('"who_playlist"')) {
          answer(message.includes('"illisible"') ? { error: 'illisible' } : { tracks: Array.from({ length: 8 }, (_, i) => ({ ...found, id: `p${i}`, title: `De la playlist ${i}` })) });
        } else if (message.includes('"who_search"')) {
          const { query, offset } = JSON.parse(message.replace(/^42\d+/, ''))[1];
          searches.push(`${query} ${offset}`);
          const tracks = Array.from({ length: 10 }, (_, i) => ({ ...found, id: `${query}${offset + i}`, title: `Résultat ${offset + i}` }));
          // Le même titre sur un autre album
          if (!offset) tracks[1] = { ...tracks[1], title: 'Résultat 0 - Remastered 2011' };
          const reply = () => answer(query === 'rien' ? { tracks: [], more: false } : { tracks: tracks.map(track => ({ ...track, artist: query })), more: offset === 0, ...playlists[query] });
          // Une réponse en retard, dépassée par la recherche suivante
          if (query === 'lente') setTimeout(reply, 1200); else reply();
        }
        else if (message.includes('"who_pick"')) answer({ success: true });
      });
    });
    await page.setViewportSize({ width: 360, height: 690 });
    await page.goto('/client?roomCode=ABCDE&pseudo=Testeur');
    await expect(page.getByRole('button', { name: 'Choisis d’abord un thème' })).toBeDisabled();
    await page.getByRole('button', { name: 'Sur les toilettes' }).click();
    await page.getByRole('button', { name: 'Chercher un morceau' }).click();
    const box = page.getByRole('searchbox');
    const results = page.getByRole('list', { name: 'Résultats' }).getByRole('button');
    // En direct : une seule recherche par pause dans la frappe
    await box.pressSequentially('testeurs', { delay: 40 });
    await expect(results.first()).toContainText('testeurs');
    expect(searches).toEqual(['testeurs 0']);
    await expect(page.getByText('Remastered')).toHaveCount(0);
    await box.press('Enter');
    await expect(box).not.toBeFocused();
    expect(searches).toHaveLength(1);
    await page.getByRole('button', { name: 'Voir plus' }).click();
    await expect(page.getByText('Résultat 19')).toBeAttached();
    await expect(page.getByText('Résultat 9', { exact: true })).toBeAttached();
    await expect(page.getByRole('button', { name: 'Voir plus' })).toHaveCount(0);

    // La playlist reste à un appui, et s'ouvre seule quand elle est le meilleur résultat
    const tab = page.getByRole('button', { name: /Désigné coupable/ });
    await expect(tab).toHaveAttribute('aria-pressed', 'false');
    await box.fill('coupable');
    await expect(results).toHaveCount(8);
    await expect(page.getByRole('status').filter({ hasText: '8 résultats, playlist Désigné' })).toHaveCount(1);
    await expect(results.first()).toContainText('De la playlist 0');
    await expect(tab).toBeInViewport({ ratio: 1 });
    expect((await overflow(page)).x).toBe(0);
    await page.getByRole('button', { name: 'Titres', exact: false }).first().click();
    await expect(results.first()).toContainText('coupable');
    await tab.click();
    await expect(results.first()).toContainText('De la playlist 0');
    await box.fill('cassée');
    await expect(results.first()).toContainText('cassée');
    await expect(page.getByRole('button', { name: '🎧 Cassée' })).toHaveCount(0);

    await box.fill('lente');
    await expect.poll(() => searches.at(-1)).toBe('lente 0');
    await box.fill('rapide');
    await expect(results.first()).toContainText('rapide');
    await page.waitForTimeout(1300);
    await expect(results.first()).toContainText('rapide');

    await box.fill('rien');
    await expect(page.getByText('Rien trouvé pour « rien »')).toBeVisible();
    await page.getByRole('button', { name: 'Effacer' }).click();
    await expect(box).toBeFocused();
    const idea = page.getByText('Pioche un artiste').locator('..').getByRole('button').first();
    const artist = await idea.innerText();
    await idea.click();
    await expect(box).toHaveValue(artist);
    await expect(results.first()).toContainText(artist);

    // Fermer ne perd rien
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.getByRole('button', { name: 'Chercher un morceau' }).click();
    await expect(box).toHaveValue(artist);
    await expect(box).not.toBeFocused();
    await page.getByRole('button', { name: /Résultat 9/ }).click();
    await expect(page.getByText('garde le secret')).toBeVisible();
    await expect(box).toHaveCount(0);
    await page.getByRole('button', { name: 'Autre morceau' }).click();
    await expect(box).toHaveValue(artist);
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.getByRole('button', { name: 'Autre thème' }).click();
    await page.getByRole('button', { name: whoPicking.themes[2] }).click();
    await page.getByRole('button', { name: 'Garder « Résultat 9 »' }).click();
    await expect(page.getByText(`Thème : ${whoPicking.themes[2]}`)).toBeVisible();
    await expectNoPageScroll(page);
  });

  for (const [width, height] of [[360, 690], [1024, 768], [1280, 720], [1920, 1080]]) {
    test(`« Qui a mis ça ? », spectateur ${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: width === 360 ? 'reduce' : 'no-preference' });
      await page.clock.install();
      let send: (event: string, data: unknown) => void;
      await simulate(page, whoPicking, 'who_round', whoOptions, emit => { send = emit; });
      await page.goto('/spectator/ABCDE');
      const stage = page.getByRole('region', { name: 'Scène de Qui a mis ça ?' });
      const title = stage.getByRole('heading', { name: 'Qui a mis ça ?' });
      const whole = async (...texts: string[]) => {
        await expect(title).toBeInViewport({ ratio: 1 });
        for (const text of texts) await expect(stage.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 });
        await expectNoPageScroll(page);
      };
      await expect(stage.getByRole('timer', { name: '42 secondes' })).toBeInViewport({ ratio: 1 });
      await whole(...whoPicking.themes, 'Prêts (14/15)');
      send('update_players', { p1: { pseudo: names[0], score: 0, isAdmin: false, connected: true } });
      await expect(page.getByRole('row').filter({ hasText: names[0] }).getByText('Prêt', { exact: true })).toBeAttached();
      send('who_round', whoLobby);
      await whole('Choisis un thème en secret', 'Devine qui a mis quoi', 'Rejoignez la partie sur votre téléphone.');

      // Les vérifications de mise en page ne doivent pas consommer le chrono de jeu.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5_000));
      send('who_round', { ...whoGuessing, running: true });
      const timer = stage.getByRole('timer');
      await expect(timer).toHaveAccessibleName('21 secondes restantes');
      await expect(timer).toBeInViewport({ ratio: 1 });
      await whole(...whoPicking.themes, found.title);
      const logo = stage.getByRole('img', { name: /^Logo / });
      const cover = stage.getByRole('img', { name: 'Jaquette du morceau' });
      await expect(logo).toBeInViewport({ ratio: 1 });
      await expect(cover).toBeInViewport({ ratio: 1 });
      await expect.poll(async () => {
        const logoBox = (await logo.boundingBox())!;
        return logoBox.x + logoBox.width - (await cover.boundingBox())!.x;
      }).toBeLessThanOrEqual(0);
      await expect(stage.getByText(names[0], { exact: true })).toHaveCount(0);
      const disk = stage.locator('.who-record .tw\\:animate-vinyl-spin');
      if (width === 360) await expect(disk).toHaveCSS('animation-name', 'none');
      else await expect(disk).toHaveCSS('animation-play-state', 'running');
      await page.clock.fastForward(2_000);
      await expect(timer).toHaveAccessibleName('19 secondes restantes');
      send('who_round', { ...whoGuessing, answered: 3, remainingMs: 19_000 });
      await whole('3 réponses');
      await expect(disk).toHaveCSS('animation-play-state', 'paused');
      await page.clock.fastForward(2_000);
      await expect(timer).toHaveAccessibleName('19 secondes restantes');

      send('who_round', { ...whoRevealed, running: true });
      const overlay = page.getByRole('region', { name: 'Révélation du morceau' });
      await expect(overlay.getByText(names[0], { exact: true })).toBeInViewport({ ratio: 1 });
      await expect(overlay.getByText(`« ${whoPicking.themes[0]} »`, { exact: true })).toBeInViewport({ ratio: 1 });
      const song = overlay.getByRole('group', { name: 'Morceau joué' });
      for (const text of [found.title, found.artist]) await expect(song.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 });
      await expect(stage.getByRole('timer')).toHaveCount(0);
      await page.clock.fastForward(4_000);
      await expect(overlay).toBeVisible();
      await page.clock.fastForward(2_500);
      await expect(overlay).toHaveCount(0);
      if (width === 360) await expect(disk).toHaveCSS('animation-name', 'none');
      else await expect(disk).toHaveCSS('animation-play-state', 'running');
      send('game_paused', { paused: true });
      await expect(disk).toHaveCSS('animation-play-state', 'paused');
      send('who_round', { ...whoRevealed, remainingMs: 10_000 });
      await whole(names[0], found.title, 'Testeur +2', 'Manche 2 sur 3', '10 s');
      await expect(logo).toBeInViewport({ ratio: 1 });
      await expect(overlay).toHaveCount(0);
      send('game_paused', { paused: false });
      send('who_round', { ...whoRevealed, remainingMs: 10_000, running: true });
      if (width !== 360) await expect(disk).toHaveCSS('animation-play-state', 'running');

      send('who_round', { ...whoGuessing, number: 4 });
      await expect(stage.getByRole('timer')).toBeVisible();
      await expect(stage.getByText(names[0], { exact: true })).toHaveCount(0);
      send('who_round', whoFinished);
      await whole(`${names[0]} & ${names[1]}`, '12 points');
    });
  }

  test('« Qui a mis ça ? », spectateur : rejoindre après la réponse ouvre directement le résultat', async ({ page }) => {
    await simulate(page, whoRevealed, 'who_round', whoOptions);
    await page.goto('/spectator/ABCDE');
    const stage = page.getByRole('region', { name: 'Scène de Qui a mis ça ?' });
    await expect(stage.getByText(names[0], { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Révélation du morceau' })).toHaveCount(0);
  });

  test('« Qui a mis ça ? », admin : les commandes tiennent sur téléphone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 690 });
    await remember(page, { adminToken: token });
    let send: (event: string, data: unknown) => void;
    const commands: unknown[] = [];
    const settings: unknown[] = [];
    await page.route(/\/api\/spotify\/status\/ABCDE$/, route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type' },
      json: { success: true, connected: true },
    }));
    await simulate(page, whoPicking, 'who_round', whoOptions,
      emit => { send = emit; },
      (name, data) => {
        if (name === 'who_next') commands.push(data);
        if (name === 'who_settings') settings.push(data);
      });
    await page.goto('/admin-room?roomCode=ABCDE');
    await expect(page.getByRole('button', { name: 'Lancer', exact: true })).toBeVisible();
    const knobs = ['Manches', 'Choix', 'Réponse', 'Suite'];
    const phases = [
      [whoLobby, 'Démarrer'],
      [{ ...whoPicking, notice: 'Aucun appareil actif : lance un morceau dans Spotify, puis réessaie.' }, 'Autres thèmes', 'Lancer'],
      [whoGuessing, 'Révéler'],
      [whoRevealed, 'Suivant'],
      [whoFinished, 'Nouvelle partie'],
    ] as const;
    for (const [round, ...buttons] of phases) {
      send('who_round', round);
      const adjustments = knobs.flatMap(name => [`${name} : moins`, `${name} : plus`]);
      for (const name of [...buttons, ...adjustments, 'Fermer la salle']) {
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
      }
      const family = page.getByRole('combobox', { name: 'Famille de thèmes' });
      if (round.phase === 'guessing') await expect(family).toHaveCount(0);
      else await expect(family).toBeInViewport({ ratio: 1 });
      expect((await overflow(page)).x).toBe(0);
    }

    send('who_round', whoGuessing);
    await expect(page.getByRole('button', { name: 'Révéler', exact: true })).toBeVisible();
    for (const name of knobs) await page.getByRole('button', { name: `${name} : plus`, exact: true }).click();
    await expect.poll(() => settings).toEqual([
      { roomCode: 'ABCDE', settings: { whoRounds: 4 } },
      { roomCode: 'ABCDE', settings: { whoPickSeconds: 75 } },
      { roomCode: 'ABCDE', settings: { whoAnswerSeconds: 35 } },
      { roomCode: 'ABCDE', settings: { whoNextSeconds: 20 } },
    ]);
    send('room_options_updated', { ...whoOptions, whoRounds: 4, whoPickSeconds: 75, whoAnswerSeconds: 35, whoNextSeconds: 20 });
    for (const text of ['Manches : 4', 'Choix : 75 s', 'Réponse : 35 s', 'Suite : 20 s']) {
      await expect(page.getByText(text, { exact: true })).toBeVisible();
    }

    send('who_round', whoRevealed);
    await expect(page.getByRole('button', { name: 'Suivant', exact: true })).toBeVisible();
    const adminStatus = page.getByRole('status').filter({ hasText: 'Morceau 3/14' });
    await expect(adminStatus).toContainText('avant la suite');
    await expect(adminStatus).not.toContainText(whoRevealed.answer.who);
    await expect(adminStatus).not.toContainText(whoRevealed.answer.theme);
    const next = page.getByRole('button', { name: 'Piste suivante' });
    await expect(next).toBeEnabled();
    send('spotify_track_changed', { track: { ...track, id: 'suivante' } });
    send('update_players', { p1: { pseudo: 'Aline', score: 2, isAdmin: false, buzzed: false, disconnected: false } });
    await expect(page.getByText('Aline', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Suivant', exact: true })).toBeVisible();
    await next.click();
    await expect.poll(() => commands).toEqual([{ roomCode: 'ABCDE', phase: 'revealed', number: whoRevealed.number }]);
  });
});
