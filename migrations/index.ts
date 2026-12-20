import * as migration_20261207_235906_initial from './20261207_235906_initial';
import * as migration_20261220_000000_users_role from './20261220_000000_users_role';

export const migrations = [
  {
    up: migration_20261207_235906_initial.up,
    down: migration_20261207_235906_initial.down,
    name: '20261207_235906_initial'
  },
  {
    up: migration_20261220_000000_users_role.up,
    down: migration_20261220_000000_users_role.down,
    name: '20261220_000000_users_role'
  },
];
