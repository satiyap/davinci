"""CLI entry point – python -m davinci."""
import argparse, sys
from .parser import parse
from .renderer import render

def main():
    ap = argparse.ArgumentParser(prog='davinci', description='Sequence diagram DSL → SVG/PNG')
    ap.add_argument('input', nargs='?', help='Input DSL file (default: stdin)')
    ap.add_argument('-o', '--output', help='Output file (default: stdout)')
    ap.add_argument('-f', '--format', choices=['svg', 'png'], default=None, help='Output format (auto-detected from -o extension)')
    ap.add_argument('-s', '--scale', type=float, default=1, help='Scale factor for PNG (default: 1)')
    ap.add_argument('--theme', default='default', help='Theme: default, vivid, corporate, ocean, earth, neon')
    args = ap.parse_args()

    fmt = args.format
    if fmt is None:
        fmt = 'png' if args.output and args.output.endswith('.png') else 'svg'

    if args.input and args.input != '-':
        with open(args.input) as f: dsl = f.read()
    else:
        dsl = sys.stdin.read()

    pr = parse(dsl)
    for e in pr.errors:
        print(f'Warning: line {e.line}: {e.message}', file=sys.stderr)

    svg = render(pr, args.theme)

    if fmt == 'png':
        try:
            from resvg_py import svg_to_bytes
        except ImportError:
            print('PNG output requires resvg-py. Install with: pip install resvg-py', file=sys.stderr)
            sys.exit(1)
        zoom = int(args.scale) if args.scale != 1 else None
        png_bytes = svg_to_bytes(svg_string=svg, zoom=zoom)
        if args.output:
            with open(args.output, 'wb') as f: f.write(png_bytes)
            print(f'Written {len(png_bytes)} bytes to {args.output}', file=sys.stderr)
        else:
            sys.stdout.buffer.write(png_bytes)
    else:
        if args.output:
            with open(args.output, 'w') as f: f.write(svg)
            print(f'Written to {args.output}', file=sys.stderr)
        else:
            print(svg, end='')

if __name__ == '__main__':
    main()
