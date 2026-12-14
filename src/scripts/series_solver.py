import json
import keyword
import re
import sys
import tokenize

import sympy as sp
from sympy.parsing.sympy_parser import (
    convert_xor,
    implicit_multiplication_application,
    standard_transformations,
    parse_expr,
)


class InvalidSeries(ValueError):
    pass


FUNCTIONS = {
    name: getattr(sp, name) for name in (
        "sin", "cos", "tan", "cot", "sec", "csc", "asin", "acos", "atan",
        "sinh", "cosh", "tanh", "exp", "log", "sqrt", "Abs", "factorial",
        "factorial2", "gamma", "binomial", "floor", "ceiling", "harmonic",
    )
}
SUPERSCRIPTS = str.maketrans("⁰¹²³⁴⁵⁶⁷⁸⁹", "0123456789")


def math_tokens(tokens, local_dict, global_dict):
    # parse_expr evaluates transformed Python. Only allow math tokens as input.
    for kind, value in tokens:
        if kind in (tokenize.NUMBER, tokenize.NEWLINE, tokenize.ENDMARKER, tokenize.NL):
            continue
        if kind == tokenize.NAME and value in local_dict:
            continue
        if value in ("+", "-", "*", "/", "^", "**", "(", ")", ",", "!"):
            continue
        raise InvalidSeries("Check the series term and index variable.")
    return tokens


def parse_term(expression, variable):
    expression = expression.translate(str.maketrans("−×·÷", "-**/"))
    expression = re.sub(
        "[⁰¹²³⁴⁵⁶⁷⁸⁹]+", lambda m: "^" + m.group().translate(SUPERSCRIPTS), expression
    )
    names = {
        **FUNCTIONS, "ln": sp.log, "abs": sp.Abs, "e": sp.E, "E": sp.E,
        "pi": sp.pi, "π": sp.pi, variable.name: variable,
    }
    try:
        term = parse_expr(
            expression,
            local_dict=names,
            global_dict={"__builtins__": {}, "Integer": sp.Integer, "Float": sp.Float},
            transformations=(math_tokens,) + standard_transformations + (
                convert_xor, implicit_multiplication_application,
            ),
        )
    except (SyntaxError, tokenize.TokenError, TypeError, ValueError, NameError, IndexError) as exc:
        raise InvalidSeries("Check the series term and index variable.") from exc
    if not isinstance(term, sp.Expr) or term.free_symbols - {variable}:
        raise InvalidSeries("Enter a single term in the chosen index variable.")
    return term


def converges_by_dirichlet(term, variable):
    # SymPy can classify cos(n)/n by its 1/n envelope alone. A sinusoid
    # with constant step outside 2*pi*Z has bounded partial sums.
    amplitude, wave = term.as_independent(sp.sin, sp.cos, as_Add=False)
    if wave.func not in (sp.sin, sp.cos):
        return False
    coefficient, power = amplitude.as_coeff_exponent(variable)
    if coefficient.has(variable) or power.is_negative is not True:
        return False
    step = wave.args[0].diff(variable)
    return (
        step.is_number and step.is_real is True
        and (step / (2 * sp.pi)).is_integer is False
    )


def main():
    payload = json.loads(sys.stdin.read())
    expression = payload["expression"]
    variable_name = payload["variable"]
    start_value = payload["startValue"]

    if not variable_name.isidentifier() or keyword.iskeyword(variable_name):
        raise InvalidSeries("The index variable must be a valid symbol name.")
    if not re.fullmatch(r"[+-]?\d+", str(start_value)):
        raise InvalidSeries("The starting index must be an integer.")

    start = int(start_value)
    variable = sp.Symbol(variable_name, integer=True)
    sequence_term = parse_term(expression, variable)
    if sequence_term.subs(variable, start).is_finite is not True:
        raise InvalidSeries("The first term must be finite at the starting index.")

    converges = converges_by_dirichlet(sequence_term, variable) or sp.Sum(
        sequence_term, (variable, start, sp.oo)
    ).is_convergent()
    if converges not in (True, False):
        raise NotImplementedError

    print(
        json.dumps(
            {
                "converges": bool(converges),
                "result": "Converges" if converges else "Diverges",
            }
        )
    )


if __name__ == "__main__":
    try:
        main()
    except InvalidSeries as error:
        print(json.dumps({"error": str(error)}))
    except NotImplementedError:
        print(json.dumps({"error": "Could not determine convergence.", "undetermined": True}))
    except Exception as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
