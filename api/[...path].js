import { createProductApiMiddleware } from "../server.mjs";

const handleApiRequest = createProductApiMiddleware();

export default function handler(request, response) {
  handleApiRequest(request, response, () => {
    response.statusCode = 404;
    response.end("API route not found.");
  });
}
