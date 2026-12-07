export const PLANS = [
  {
    name: 'Free',
    slug: 'free',
    quota: 10,
    pagesPerPdf: 25,
    charsPerFile: 500_000,
    price: {
      amount: 0,
      priceIds: {
        test: '',
        production: '',
      },
    },
  },
  {
    name: 'Pro',
    slug: 'pro',
    quota: 50,
    pagesPerPdf: 100,
    charsPerFile: 2_000_000,
    price: {
      amount: 899,
      priceIds: {
        test: 'price_1Ovm6wSESlrGgiO0vuEBx6Ph',
        production: '',
      },
    },
  },
]