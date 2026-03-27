#!/usr/bin/env python3
"""Generate gallery-python.html with SVG+PNG tabs from DSL examples."""
import html, os, subprocess, sys

EXAMPLES = [
    ("01", "Participant Types"),
    ("02", "Messages & Arrows"),
    ("03", "Delayed Messages"),
    ("04", "Activation"),
    ("05", "Notes"),
    ("06", "Fragments"),
    ("07", "Create & Destroy"),
    ("08", "Spacing & Dividers"),
    ("09", "Autonumbering"),
    ("10", "Boxes & Groups"),
    ("11", "Global Styles"),
    ("12", "Lifeline Styles"),
    ("13", "Text Formatting"),
    ("14", "Multiline Title"),
    ("15", "Bottom Participants"),
    ("16", "Frames"),
    ("17", "E-Commerce Flow"),
    ("18", "OTT Streaming"),
    ("19", "Food Delivery"),
    ("20", "CI/CD Pipeline"),
]

DSL_FILES = {
    "01": "help/01-participants.dsl", "02": "help/02-messages.dsl",
    "03": "help/03-delays.dsl", "04": "help/04-activation.dsl",
    "05": "help/05-notes.dsl", "06": "help/06-fragments.dsl",
    "07": "help/07-create-destroy.dsl", "08": "help/08-spacing.dsl",
    "09": "help/09-autonumber.dsl", "10": "help/10-boxes-groups.dsl",
    "11": "help/11-global-styles.dsl", "12": "help/12-lifeline-styles.dsl",
    "13": "help/13-text-formatting.dsl", "14": "help/14-multiline-title.dsl",
    "15": "help/15-bottom-participants.dsl", "16": "help/16-frames.dsl",
    "17": "help/17-complex.dsl", "18": "help/18-ott-streaming.dsl",
    "19": "help/19-food-delivery.dsl", "20": "help/20-cicd.dsl",
}

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
CLI_DIR = os.path.join(os.path.dirname(SCRIPT_DIR), "python-cli")

def run_cli(dsl_path, fmt="svg"):
    """Run python-cli and return output bytes."""
    cmd = [sys.executable, "-m", "davinci", dsl_path, "-f", fmt]
    r = subprocess.run(cmd, capture_output=True, cwd=CLI_DIR)
    if r.returncode != 0:
        print(f"ERROR: {dsl_path} ({fmt}): {r.stderr.decode()}", file=sys.stderr)
        return None
    return r.stdout

def main():
    parts = []
    toc = []
    for i, (num, title) in enumerate(EXAMPLES, 1):
        dsl_file = os.path.join(SCRIPT_DIR, DSL_FILES[num])
        dsl_text = open(dsl_file).read()
        print(f"  [{i}/{len(EXAMPLES)}] {title}...", end=" ", flush=True)
        svg_bytes = run_cli(dsl_file, "svg")
        if not svg_bytes:
            print("FAILED")
            continue
        svg_str = svg_bytes.decode("utf-8")
        png_file = DSL_FILES[num].replace(".dsl", "-python.png")
        eid = f"ex-{num}"
        toc.append(f'      <li><a href="#{eid}">{i}. {html.escape(title)}</a></li>')
        parts.append(f'''  <div class="example" id="{eid}">
    <div class="example-header">{i}. {html.escape(title)}</div>
    <div class="example-content">
      <div class="dsl-panel">
        <h3>DSL Source</h3>
        <pre>{html.escape(dsl_text)}</pre>
      </div>
      <div class="render-panel">
        <div class="tab-bar"><button class="tab active" onclick="switchTab(this,\'svg\')">SVG</button><button class="tab" onclick="switchTab(this,\'png\')">PNG</button></div>
        <div class="tab-content svg-content">{svg_str}</div>
        <div class="tab-content png-content" style="display:none"><img src="{png_file}" alt="{html.escape(title)}" /></div>
      </div>
    </div>
  </div>''')
        print("OK")

    out = f'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Davinci Python CLI — Example Gallery</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }}
    h1 {{ text-align: center; color: #1e3a8a; margin-bottom: 8px; }}
    .subtitle {{ text-align: center; color: #64748b; margin-bottom: 30px; font-size: 14px; }}
    .example {{ background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 30px; overflow: hidden; }}
    .example-header {{ background: #1e40af; color: white; padding: 12px 20px; font-size: 18px; font-weight: 600; }}
    .example-content {{ display: grid; grid-template-columns: minmax(300px, 400px) 1fr; gap: 0; }}
    @media (max-width: 900px) {{ .example-content {{ grid-template-columns: 1fr; }} }}
    .dsl-panel {{ border-right: 1px solid #e5e7eb; background: #1e1e1e; }}
    .dsl-panel h3 {{ margin: 0; padding: 10px 15px; background: #2d2d2d; color: #888; font-size: 12px; font-weight: 500; text-transform: uppercase; }}
    .dsl-panel pre {{ margin: 0; padding: 15px; color: #d4d4d4; font-family: 'Fira Code', Consolas, monospace; font-size: 12px; line-height: 1.4; overflow-x: auto; white-space: pre-wrap; word-break: break-word; }}
    .render-panel {{ background: #fafafa; overflow: auto; }}
    .tab-bar {{ display: flex; gap: 0; background: #e5e7eb; }}
    .tab {{ padding: 8px 20px; border: none; background: transparent; cursor: pointer; font-size: 13px; font-weight: 600; color: #64748b; }}
    .tab.active {{ background: #fafafa; color: #1e40af; }}
    .tab-content {{ padding: 20px; }}
    .tab-content svg, .tab-content img {{ max-width: 100%; height: auto; }}
    .toc {{ background: white; border-radius: 12px; padding: 20px; margin-bottom: 30px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }}
    .toc h2 {{ margin: 0 0 15px 0; color: #1e3a8a; }}
    .toc-list {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; list-style: none; padding: 0; margin: 0; }}
    .toc-list a {{ color: #1e40af; text-decoration: none; padding: 8px 12px; border-radius: 6px; display: block; }}
    .toc-list a:hover {{ background: #eff6ff; }}
  </style>
</head>
<body>
  <h1>Davinci Python CLI — Example Gallery</h1>
  <p class="subtitle">Generated by <code>python-cli</code> · SVG + PNG output via resvg-python</p>
  <div class="toc">
    <h2>Table of Contents</h2>
    <ul class="toc-list">
{chr(10).join(toc)}
    </ul>
  </div>
{chr(10).join(parts)}
  <script>
    function switchTab(btn, type) {{
      const panel = btn.closest('.render-panel');
      panel.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      panel.querySelector('.svg-content').style.display = type === 'svg' ? '' : 'none';
      panel.querySelector('.png-content').style.display = type === 'png' ? '' : 'none';
    }}
  </script>
</body>
</html>'''

    outpath = os.path.join(SCRIPT_DIR, "gallery-python.html")
    with open(outpath, "w") as f:
        f.write(out)
    print(f"\nWrote {outpath} ({os.path.getsize(outpath)} bytes)")

if __name__ == "__main__":
    main()
