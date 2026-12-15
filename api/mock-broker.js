import { handleMockBroker } from '../server/mock-broker/index.mjs';

export default function handler(request, response) {
  return handleMockBroker(request, response, '/api/mock-broker');
}
