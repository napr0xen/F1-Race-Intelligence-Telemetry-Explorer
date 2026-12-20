class ApiError(Exception):
    STATUS = {"invalid_request": 400, "not_found": 404, "data_unavailable": 503, "load_failed": 502,
              "model_not_trained": 503}

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message, self.status = code, message, self.STATUS[code]
