import { Ebook } from '../components/Modals/EbookModal';

export const ebooksData: Ebook[] = [
  {
    id: 'the-human-dimension',
    title: 'The Human Dimension',
    subtitle: 'An Exploration of the Mind, Power, and the Human Condition',
    author: 'Jethro Samson',
    pages: 184,
    readers: '140+',
    price: '₦5,000',
    amountInKobo: 500000,
    coverImg: '/assets/images/the-human-dimension.jpg',
    synopsis: 'A profound exploration into human psychology, internal sovereignty, and the hidden mechanics of influence and personal power. Crafted for thinkers, builders, and creators aiming to understand the human condition at its deepest roots.',
    keyTopics: [
      'Deconstructing the psychology of personal power and self-mastery',
      'The architecture of the mind, perception, and emotional discipline',
      'Navigating social dynamics, influence, and strategic composure',
      'Synthesizing timeless philosophy into modern, actionable human wisdom'
    ],
    paystackPaymentLink: 'https://paystack.com/pay/the-human-dimension',
  }
];
