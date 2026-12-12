class AppException(Exception):
    def __init__(self, code: str, message: str, status_code: int, headers: dict | None = None):
        self.code = code
        self.message = message
        self.status_code = status_code
        self.headers = headers or {}
        super().__init__(message)


class BadRequestException(AppException):
    def __init__(self, code: str, message: str):
        super().__init__(code=code, message=message, status_code=400)


class NotFoundException(AppException):
    def __init__(self, code: str, message: str):
        super().__init__(code=code, message=message, status_code=404)


class UnauthorizedException(AppException):
    def __init__(self, code: str, message: str):
        super().__init__(code=code, message=message, status_code=401)


class ForbiddenException(AppException):
    def __init__(self, code: str, message: str):
        super().__init__(code=code, message=message, status_code=403)


class ConflictException(AppException):
    def __init__(self, code: str, message: str):
        super().__init__(code=code, message=message, status_code=409)


class TooManyRequestsException(AppException):
    def __init__(self, retry_after: int, message: str = "Too many attempts. Please try again later."):
        super().__init__(
            code="RATE_LIMITED",
            message=message,
            status_code=429,
            headers={"Retry-After": str(max(1, int(retry_after)))},
        )


class ServiceUnavailableException(AppException):
    def __init__(self, code: str, message: str):
        super().__init__(code=code, message=message, status_code=503)
