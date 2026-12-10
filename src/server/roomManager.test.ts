import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager } from './roomManager';

test('RoomManager assigns host on first join and promotes next participant when host leaves', () => {
  const manager = new RoomManager();
  const join1 = manager.joinRoom('movie-night', 'client-a', 'Alex', 1000);
  const join2 = manager.joinRoom('movie-night', 'client-b', 'Sam', 2000);

  assert.equal(join1.participant.isHost, true);
  assert.equal(join2.participant.isHost, false);
  assert.equal(join2.room.hostId, 'client-a');
  assert.equal(join2.room.participants.length, 2);

  const left = manager.leaveRoom('movie-night', 'client-a', 3000);
  assert.equal(left?.room.hostId, 'client-b');
  assert.equal(left?.room.participants[0]?.isHost, true);
});

test('RoomManager enforces hostLock on playback controls while allowing queue additions', () => {
  const manager = new RoomManager();
  manager.joinRoom('cinema', 'host-1', 'Host', 1000);
  manager.joinRoom('cinema', 'guest-1', 'Guest', 1500);

  const lockRes = manager.toggleHostLock('cinema', 'host-1', true, 2000);
  assert.equal(lockRes.ok, true);

  manager.loadVideo(
    'cinema',
    'host-1',
    {
      videoId: 'aqz-KE-bpKQ',
      title: 'Big Buck Bunny',
      author: 'Blender Foundation',
      duration: 600,
    },
    2200,
  );

  const guestPlay = manager.play('cinema', 'guest-1', 12, 2500);
  assert.equal(guestPlay.ok, false);

  const hostPlay = manager.play('cinema', 'host-1', 12, 3000);
  assert.equal(hostPlay.ok, true);

  const guestQueue = manager.addToQueue(
    'cinema',
    'guest-1',
    {
      videoId: 'R6MlUcmOul8',
      title: 'Tears of Steel',
      author: 'Blender',
      duration: 734,
    },
    3500,
  );
  assert.equal(guestQueue.ok, true);
  if (guestQueue.ok) {
    assert.equal(guestQueue.queue.length, 1);
  }
});

test('RoomManager advances snapshot effective time accurately when playing', () => {
  const manager = new RoomManager();
  manager.joinRoom('lounge', 'c1', 'Alex', 10_000);
  manager.loadVideo(
    'lounge',
    'c1',
    {
      videoId: 'aqz-KE-bpKQ',
      title: 'Big Buck Bunny',
      author: 'Blender Foundation',
      duration: 600,
    },
    10_000,
  );
  manager.play('lounge', 'c1', 20, 10_000);

  const snapshot = manager.getRoomSnapshot('lounge', 18_000);
  assert.ok(snapshot);
  assert.equal(snapshot.playback.isPlaying, true);
  assert.equal(snapshot.playback.currentTime, 28);
});
