-- Store the real PaymentIntent on every payment so refunds match deterministically.
--
-- Modern Stripe severs the invoice <-> charge <-> PaymentIntent links: a
-- charge.refunded event only carries the PI (pi_…) and the customer, and the
-- invoice object exposes neither its charge nor its PI. Subscription payment rows
-- key on the invoice id (in_…), so a refund's PI never matched them — the
-- clawback silently no-op'd.
--
-- Fix: resolve the PI at invoice.paid time via the InvoicePayment object and store
-- it here. The charge.refunded handler then matches charge.payment_intent against
-- stripe_pi_id exactly, no customer+amount heuristic.
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS stripe_pi_id text;
CREATE INDEX IF NOT EXISTS payments_stripe_pi_id_idx ON public.payments(stripe_pi_id);
