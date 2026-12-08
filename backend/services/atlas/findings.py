"""Un hallazgo: lo que el análisis encontró, cómo lo encontró y con qué evidencia."""

SEVERITIES = ("error", "aviso", "sugerencia", "dato")
METHODS = ("regla", "estadistica", "heuristica", "modelo")


class Finding:
    __slots__ = ("code", "severity", "method", "area", "message", "entities", "evidence")

    def __init__(self, code, severity, method, area, message, entities=(), evidence=None):
        assert severity in SEVERITIES and method in METHODS, (severity, method)
        self.code, self.severity, self.method, self.area = code, severity, method, area
        self.message, self.entities, self.evidence = message, list(entities), evidence or []

    def to_dict(self):
        return {"code": self.code, "severity": self.severity, "method": self.method, "area": self.area,
                "message": self.message, "entities": self.entities, "evidence": self.evidence}
