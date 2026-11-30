import { createProductApiMiddleware } from "../server.mjs";

const handleApiRequest = createProductApiMiddleware();

export default function handler(request, response) {
  const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const apiPath = requestUrl.searchParams.get("__api_path");

  if (apiPath !== null) {
    requestUrl.searchParams.delete("__api_path");
    request.url = `/api/${apiPath.replace(/^\/+/, "")}${requestUrl.search}`;
  }

  handleApiRequest(request, response, () => {
    response.statusCode = 404;
    response.end("API route not found.");
  });
}
