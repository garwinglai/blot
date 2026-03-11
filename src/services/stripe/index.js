/**
 * Stripe client singleton for server-side usage.
 * Import: import { stripe } from "@/services/stripe"
 */
import Stripe from "stripe";

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
