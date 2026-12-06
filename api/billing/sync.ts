import { handleSyncCheckout } from '../../server/billing.js';
import { runOnVercel, type NodeApiRequest, type NodeApiResponse } from '../../server/vercelAdapter.js';

export default function handler(req: NodeApiRequest, res: NodeApiResponse) {
  return runOnVercel(req, res, handleSyncCheckout);
}
