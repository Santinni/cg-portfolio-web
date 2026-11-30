import * as migration_20260727_210124_initial_schema from './20260727_210124_initial_schema';
import * as migration_20261109_232019_professional_profile from './20261109_232019_professional_profile';
import * as migration_20261110_000115_profile_command_replay from './20261110_000115_profile_command_replay';
import * as migration_20261129_195439_payload_3_94_upgrade from './20261129_195439_payload_3_94_upgrade';

export const migrations = [
  {
    up: migration_20260727_210124_initial_schema.up,
    down: migration_20260727_210124_initial_schema.down,
    name: '20260727_210124_initial_schema',
  },
  {
    up: migration_20261109_232019_professional_profile.up,
    down: migration_20261109_232019_professional_profile.down,
    name: '20261109_232019_professional_profile',
  },
  {
    up: migration_20261110_000115_profile_command_replay.up,
    down: migration_20261110_000115_profile_command_replay.down,
    name: '20261110_000115_profile_command_replay',
  },
  {
    up: migration_20261129_195439_payload_3_94_upgrade.up,
    down: migration_20261129_195439_payload_3_94_upgrade.down,
    name: '20261129_195439_payload_3_94_upgrade'
  },
];
