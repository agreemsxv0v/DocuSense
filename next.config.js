/** @type {import('next').NextConfig} */
const nextConfig = {
    // hides the round Next.js badge that appears while developing
    devIndicators: false,
    async redirects() {
        return [
            {
                source: '/sign-in',
                destination: '/api/auth/login',
                permanent: true,
            },
            {
                source: '/sign-up',
                destination: '/api/auth/register',
                permanent: true,
            },
        ]
    },
    webpack: (
        config,
        { buildId, dev, isServer, defaultLoaders, webpack }
    ) => {
        config.resolve.alias.canvas = false
        config.resolve.alias.encoding = false
        return config
    },
}

module.exports = nextConfig
