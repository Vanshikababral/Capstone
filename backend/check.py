import os, sys
os.chdir(os.path.abspath(os.path.dirname(__file__)))
sys.path.append('.')
import django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'backend.settings')
django.setup()
from django.core.management import call_command
call_command('check')
