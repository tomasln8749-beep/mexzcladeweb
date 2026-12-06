$r = Import-Csv 'C:\Users\PC\Desktop\TOMK\web2.2\liked_clasificado.csv' -Encoding UTF8
$r[0].PSObject.Properties.Name | ForEach-Object { Write-Output $_ }
