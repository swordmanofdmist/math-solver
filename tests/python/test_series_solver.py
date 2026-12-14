import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch


PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(PROJECT_ROOT / ".python-libs"))
sys.path.insert(0, str(PROJECT_ROOT / "src" / "scripts"))

from series_solver import main


class SeriesSolverTests(unittest.TestCase):
    def solve(self, expression, variable="n", start_value="1"):
        output = io.StringIO()
        payload = {
            "expression": expression,
            "variable": variable,
            "startValue": start_value,
        }

        with patch("sys.stdin", io.StringIO(json.dumps(payload))), patch(
            "sys.stdout", output
        ):
            main()

        return json.loads(output.getvalue())

    def test_p_series_with_exponent_notation_converges(self):
        self.assertEqual(
            self.solve("1/n^2"),
            {"converges": True, "result": "Converges"},
        )

    def test_harmonic_series_diverges(self):
        self.assertEqual(
            self.solve("1/n"),
            {"converges": False, "result": "Diverges"},
        )

    def test_geometric_series_converges(self):
        self.assertEqual(
            self.solve("1/2^n"),
            {"converges": True, "result": "Converges"},
        )

    def test_supports_a_custom_index_and_start_value(self):
        self.assertEqual(
            self.solve("1/k^2", variable="k", start_value="3"),
            {"converges": True, "result": "Converges"},
        )

    def test_rejects_an_invalid_index_name(self):
        with self.assertRaisesRegex(ValueError, "valid symbol name"):
            self.solve("1/n", variable="n + 1")

    def test_oscillating_terms_with_decreasing_amplitude_converge(self):
        for term in ("cos(n) / n", "sin(n)/n", "2*cos(3*n+1)/sqrt(n)"):
            with self.subTest(term=term):
                self.assertTrue(self.solve(term)["converges"])

    def test_oscillation_alone_does_not_prove_convergence(self):
        for term in ("cos(n)", "cos(2*pi*n)/n", "(1+cos(n))/n"):
            with self.subTest(term=term):
                self.assertFalse(self.solve(term)["converges"])

    def test_exponentials_and_pasted_notation(self):
        for term in ("e^(-n)", "1/n²", "1/(2n + 1)^2", "1/n!"):
            with self.subTest(term=term):
                self.assertTrue(self.solve(term)["converges"])

    def test_zero_start_is_allowed_when_defined(self):
        self.assertTrue(self.solve("(1/2)^n", start_value="0")["converges"])
        with self.assertRaisesRegex(ValueError, "first term"):
            self.solve("1/n^2", start_value="0")

    def test_invalid_input_does_not_produce_a_verdict(self):
        for term, start in (("1/k^2", "1"), ("1/(n+", "1"), ("n", "1.5"), ("n", "n")):
            with self.subTest(term=term, start=start), self.assertRaises(ValueError):
                self.solve(term, start_value=start)


if __name__ == "__main__":
    unittest.main()
