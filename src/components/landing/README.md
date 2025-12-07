# Landing Page Components

Clean, minimal landing page components for Blot.dev

## Structure

```
landing/
├── index.js              # Barrel export for all components
├── constants.js          # Shared constants (chat prompts, typing config)
├── TopNav.jsx           # Fixed navigation with scroll effect
├── Hero.jsx             # Hero section with headline and CTA
├── ChatDemo.jsx         # Interactive chat demo with typewriter effect
├── Footer.jsx           # Footer with social links
├── WaitlistModal.jsx    # Email collection modal
└── components/          # Shared sub-components
    ├── Popover.jsx      # Info popover tooltip
    └── PopoverButton.jsx # Button with popover trigger
```

## Components

### TopNav
Fixed navigation bar that transitions from transparent to solid background on scroll.
- Props: `onOpenWaitlist` - Function to open waitlist modal

### Hero
Hero section with announcement bubble, headline with Blottie logo, and tagline.
- Props: `onOpenWaitlist` - Function to open waitlist modal

### ChatDemo
Interactive chat bubble with typewriter animation and action buttons.
- Props: `onOpenWaitlist` - Function to open waitlist modal
- Uses constants from `constants.js`
- Managed sub-components in `components/` folder

### Footer
Simple footer with Blottie logo, social links, and copyright.
- No props

### WaitlistModal
Modal for collecting email addresses for waitlist.
- Props: `isOpen`, `onClose`
- Handles form submission to `/api/waitlist`

## Design Tokens

Uses Tailwind theme colors:
- `paper` - Off-white background (#faf8f5)
- `ink` - Dark text (#2a2a2e)
- `plum` - Brand purple (#795da5)
- `graphite` - Medium grey (#7d8791)
- `sketch` - Light grey (#b0b7bf)

## Usage

```jsx
import { TopNav, Hero, ChatDemo, Footer, WaitlistModal } from "@/components/landing";

export default function LandingPage() {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <TopNav onOpenWaitlist={() => setIsModalOpen(true)} />
      <Hero onOpenWaitlist={() => setIsModalOpen(true)} />
      <ChatDemo onOpenWaitlist={() => setIsModalOpen(true)} />
      <Footer />
      <WaitlistModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </>
  );
}
```
