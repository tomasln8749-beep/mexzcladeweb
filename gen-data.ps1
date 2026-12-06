$rows = Import-Csv 'C:\Users\PC\Desktop\TOMK\web2.2\liked_clasificado.csv' -Encoding UTF8
$out = New-Object System.Collections.Generic.List[string]
$out.Add('const cancionesData = [')
$i = 0
foreach ($r in $rows) {
  $i++
  $v = @($r.PSObject.Properties | ForEach-Object { $_.Value })
  # Column order: 0 URI cancion, 1 nombre cancion, 2 URI artista, 3 nombre artista,
  # 4 URI album, 5 nombre album, 6 URI artista album, 7 nombre artista album,
  # 8 fecha lanzamiento, 9 url imagen, 10 num disco, 11 num cancion,
  # 12 duracion ms, 13 preview url, 14 explicito, 15 popularidad, 16 ISRC,
  # 17 anadido por, 18 anadido en, 19 categoria
  $artistUris = @($v[2] -split ',')
  $dur = 0; [void][int]::TryParse($v[12], [ref]$dur)
  $disc = 0; [void][int]::TryParse($v[10], [ref]$disc)
  $track = 0; [void][int]::TryParse($v[11], [ref]$track)
  $pop = 0; [void][int]::TryParse($v[15], [ref]$pop)
  $obj = [ordered]@{
    artista = $v[3]
    album = $v[5]
    cancion = $v[1]
    fecha = $v[8]
    portada = $v[9]
    uri = $artistUris[0]
    uriCancion = $v[0]
    uriAlbum = $v[4]
    previewUrl = $v[13]
    duracionMs = $dur
    numeroDisco = $disc
    numeroPista = $track
    esExplicita = ($v[14] -eq 'True')
    popularidad = $pop
    isrc = $v[16]
    agregadoEn = $v[18]
    categoria = $v[19]
  }
  $json = $obj | ConvertTo-Json -Compress
  $comma = if ($i -lt $rows.Count) { ',' } else { '' }
  $out.Add('  ' + $json + $comma)
}
$out.Add('];')
[System.IO.File]::WriteAllLines('C:\Users\PC\Desktop\TOMK\web2.2\data.js', $out, (New-Object System.Text.UTF8Encoding($false)))
Write-Output ('rows=' + $rows.Count)
