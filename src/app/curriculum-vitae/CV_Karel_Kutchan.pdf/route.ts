import { publicPdf } from '@/lib/professional-profile/download'
export const dynamic = 'force-dynamic'
export const GET = (request: Request) => publicPdf(request, 'en')
export const HEAD = (request: Request) => publicPdf(request, 'en', true)
