'use strict';
require('dotenv').config();
const { spawnBot } = require('../lib/worker');

(async () => {
  const { done } = await spawnBot(
    { id: 1 },
    {
      onWatching: () => console.log('PLAYING — check the window'),
      onError: (_, m) => console.log('ERROR:', m),
      onEnd: () => console.log('ended'),
    }
  );
  setTimeout(() => process.exit(0), 45000);
  await done;
})();