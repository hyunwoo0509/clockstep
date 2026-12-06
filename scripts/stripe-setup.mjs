import Stripe from 'stripe';

const lookupKey = 'clockstep_pro_monthly';
const key = process.env.STRIPE_SECRET_KEY?.trim();
if (!key) {
  console.error('Set STRIPE_SECRET_KEY to a Stripe secret key (test mode is fine).');
  process.exit(1);
}

const stripe = new Stripe(key);
const existing = await stripe.prices.list({ lookup_keys: [lookupKey], limit: 1 });
if (existing.data[0]) {
  console.log(existing.data[0].id);
  process.exit(0);
}

const product = await stripe.products.create({ name: 'Clockstep Pro' });
const price = await stripe.prices.create({
  product: product.id,
  unit_amount: 999,
  currency: 'usd',
  recurring: { interval: 'month' },
  lookup_key: lookupKey,
  nickname: 'Clockstep Pro monthly',
});
console.log(price.id);
