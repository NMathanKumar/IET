#!/usr/bin/env python3
"""
Comprehensive Jest test runner with complete output capture
"""

import subprocess
import sys
import os
from pathlib import Path
from datetime import datetime

def main():
    work_dir = r'c:\Users\mathankumar.n\Downloads\HST_IDP'
    output_file = Path(work_dir) / 'test-results.txt'
    
    print('=' * 70)
    print('Jest Test Runner - Capturing Complete Output')
    print('=' * 70)
    print(f'Working Directory: {work_dir}')
    print(f'Output File: {output_file}')
    print(f'Timestamp: {datetime.now().isoformat()}')
    print('=' * 70)
    
    os.chdir(work_dir)
    
    try:
        # Run npm test:run, capturing all output
        print('\nExecuting: npm run test:run\n')
        
        # Use a combined pipe to capture both stdout and stderr
        process = subprocess.Popen(
            ['npm', 'run', 'test:run'],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1
        )
        
        all_output = []
        
        # Read output line by line
        for line in process.stdout:
            print(line, end='')
            all_output.append(line)
        
        returncode = process.wait()
        
        # Write to file
        full_output = ''.join(all_output)
        output_file.write_text(full_output, encoding='utf-8')
        
        print('\n' + '=' * 70)
        print(f'✓ Test output captured to: {output_file}')
        print(f'Exit Code: {returncode}')
        print('=' * 70)
        
        # Print summary
        lines = full_output.split('\n')
        print('\n' + '=' * 70)
        print('OUTPUT SUMMARY:')
        print('=' * 70)
        
        # Look for test summary lines
        for line in lines:
            if 'Tests:' in line or 'Suites:' in line or 'Snapshots:' in line or 'Time:' in line or 'FAIL' in line or 'PASS' in line:
                print(line)
        
        return returncode
        
    except FileNotFoundError as e:
        error_msg = f'Error: npm not found. Make sure Node.js is installed.\n{str(e)}'
        output_file.write_text(error_msg, encoding='utf-8')
        print(error_msg)
        return 1
    except Exception as e:
        error_msg = f'Error executing tests: {str(e)}'
        output_file.write_text(error_msg, encoding='utf-8')
        print(error_msg)
        return 1

if __name__ == '__main__':
    sys.exit(main())
