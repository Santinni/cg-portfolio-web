import { postgresAdapter } from '@payloadcms/db-postgres'
import { payloadCloudPlugin } from '@payloadcms/payload-cloud'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { About } from './collections/About'
import { Authors } from './collections/Authors'
import { Contact } from './collections/Contact'
import { Media } from './collections/Media'
import { Posts } from './collections/Posts'
import { Projects } from './collections/Projects'
import { Services } from './collections/Services'
import { Topics } from './collections/Topics'
import { Users } from './collections/Users'
import { ProfessionalProfiles } from './collections/ProfessionalProfiles'
import { ProfileReleases } from './collections/ProfileReleases'
import { CvVariants } from './collections/CvVariants'
import { professionalTables } from './lib/professional-profile/tables'
import { MAX_MEDIA_FILE_SIZE } from './lib/content/mediaGuards'
import { migrations } from './migrations'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
// Operations set these before importing the config. Preflight never migrates,
// creates a database, or opens a writable connection.
const profileReadOnly = process.env.PROFILE_PREFLIGHT_READ_ONLY === 'true'
const profileExplicitMigrations = process.env.PROFILE_EXPLICIT_MIGRATIONS === 'true'

export default buildConfig({
  admin: {
    user: Users.slug,
    components: {
      beforeNavLinks: ['/components/admin/professional-profile/NavLink'],
      views: {
        professionalProfile: {
          Component: '/components/admin/professional-profile/View',
          path: '/professional-profile',
        },
      },
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Users,
    Projects,
    Services,
    Media,
    About,
    Contact,
    Posts,
    Topics,
    Authors,
    ProfessionalProfiles,
    ProfileReleases,
    CvVariants,
  ],
  editor: lexicalEditor(),
  jobs: { access: { run: () => false } },
  upload: {
    abortOnLimit: true,
    limits: { fileSize: MAX_MEDIA_FILE_SIZE, files: 10 },
  },
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    push: false,
    disableCreateDatabase: profileReadOnly || profileExplicitMigrations,
    beforeSchemaInit: [({ schema }) => ({ ...schema, tables: { ...schema.tables, ...professionalTables } })],
    pool: {
      connectionString: process.env.DATABASE_URI || '',
      ...(profileReadOnly ? {
        // The installed adapter retains one connection for reconnect monitoring.
        max: 2,
        connectionTimeoutMillis: 15000,
        options: '-c default_transaction_read_only=on -c statement_timeout=15000',
      } : {}),
    },
    prodMigrations: profileReadOnly || profileExplicitMigrations ? undefined : migrations,
  }),
  sharp,
  plugins: [
    payloadCloudPlugin(),
    // storage-adapter-placeholder
  ],
})
