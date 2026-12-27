import NotThere from '@/components/NotThere'

export const metadata = { title: 'Page not found | DocuSense' }

const NotFound = () => (
    <NotThere
        title='This page is not here'
        text='The link may be wrong, or the page may have moved.'
        links={[
            { href: '/', label: 'Go home' },
            { href: '/dashboard', label: 'Your files' },
        ]}
    />
)

export default NotFound
