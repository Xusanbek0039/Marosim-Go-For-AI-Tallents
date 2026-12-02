"""Re-create the vector MG logo: python tools/mg-loader/vectorize/run.py
Steps: 1) rough polynomial fit of the swoosh edges, 2) sub-pixel edge measurement guided by that fit,
3) trace every part, fit the swoosh, bleed fill colours -> logo.json (paths + two WebP fills).
Output: tools/mg-loader/logo.json (consumed by tools/mg-loader/build.mjs). Needs: numpy, opencv-python."""
import os, runpy, shutil, tempfile
here=os.path.dirname(os.path.abspath(__file__))
work=tempfile.mkdtemp(prefix='mg-logo-'); os.chdir(work)
for step in ('1_fit_swoosh.py','2_measure_swoosh.py','3_build_logo.py'):
    runpy.run_path(os.path.join(here,step),run_name='__main__')
shutil.copy(os.path.join(work,'logo2.json'),os.path.join(here,'..','logo.json'))
print('wrote',os.path.normpath(os.path.join(here,'..','logo.json')))
