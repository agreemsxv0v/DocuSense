import NotThere from '@/components/NotThere'

// a chat or file that was deleted, or that belongs to another account
const NotFound = () => (
    <NotThere
        title='This chat is no longer here'
        text='It may have been deleted, or it was opened while signed in to a different account.'
        links={[
            { href: '/dashboard', label: 'Your files' },
            { href: '/chat', label: 'Start a new chat' },
        ]}
    />
)

export default NotFound
