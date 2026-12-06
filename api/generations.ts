import { handleGenerations } from '../server/handlers';
import { runOnVercel, type NodeApiRequest, type NodeApiResponse } from '../server/vercelAdapter';

export default function handler(req: NodeApiRequest, res: NodeApiResponse) {
  return runOnVercel(req, res, handleGenerations);
}
