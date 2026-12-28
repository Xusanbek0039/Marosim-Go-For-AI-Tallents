class ApiSecurityHeadersMiddleware:
    """API responses carry personal data: never cache them and never let them be framed or sniffed.

    A view that serves a file anyone may see can set ``response.public_file = True`` to keep its own
    Cache-Control.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path.startswith("/api/"):
            if not getattr(response, "public_file", False):
                response["Cache-Control"] = "no-store"
                response["Pragma"] = "no-cache"
            response.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
            if not request.path.startswith("/api/v1/docs/"):
                response.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        elif request.path.startswith("/media/"):
            # Uploaded files are re-encoded images; never let them execute or be framed.
            response["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; sandbox"
            response["X-Content-Type-Options"] = "nosniff"
        return response
