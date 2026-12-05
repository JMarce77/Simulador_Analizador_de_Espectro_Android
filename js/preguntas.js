/* Preguntas de comprobación de cada escenario (window.FSH4Preguntas).
 *
 * Al terminar un escenario de la práctica se plantean 2 o 3 preguntas cortas sobre lo que se
 * acaba de ver en pantalla, para distinguir «he seguido los pasos» de «lo he entendido».
 * Dos tipos:
 *   opciones  { t: enunciado, o: [opciones], c: índice de la correcta, e: explicación, s: apartado del manual }
 *   numero    { t: enunciado, n: valor, tol: tolerancia, u: unidad, e: explicación, s: apartado }
 * Los valores salen de los datos del escenario (generador.js) y de la física de la medida.
 */
(function (global) {
  'use strict';

  const PREGUNTAS = {
    // ---------- Nivel 1: manejo básico ----------
    'wcdma-2100': [
      { t: '¿Qué potencia tiene la portadora WCDMA del escenario?', n: -3.7, tol: 1, u: 'dBm',
        e: 'La portadora es de -3.7 dBm. Con la medida Channel Power y el estándar 3GPP WCDMA el FSH4 integra toda la potencia del canal de 3.84 MHz, que es lo que hay que medir en una señal de banda ancha.', s: '5.1.2' },
      { t: 'Con RBW de 30 kHz, el pico de la traza queda bastante por debajo de -3.7 dBm. ¿Por qué?',
        o: ['El cable pierde esa potencia', 'Cada RBW solo recoge una parte de la potencia repartida en los 3.84 MHz del canal', 'El nivel de referencia está mal puesto', 'El preamplificador está apagado'], c: 1,
        e: 'En una señal de banda ancha la potencia se reparte por todo el canal: un filtro de 30 kHz recoge unos 10·log(3.84 MHz / 30 kHz) ≈ 21 dB menos que el total. Por eso se usa Channel Power, que integra el canal completo.', s: '5.2.3.1' },
      { t: '¿Qué ancho tiene el canal WCDMA que integra Channel Power?', n: 3.84, tol: 0.1, u: 'MHz',
        e: 'El estándar 3GPP WCDMA usa un ancho de canal de 3.84 MHz (la velocidad de chip), dentro de una canalización de 5 MHz.', s: '5.1.2.1' }
    ],
    'laboratorio-libre': [
      { t: '¿A qué frecuencias aparecen los armónicos del tono de prueba de 1 GHz?',
        o: ['1.5 y 2 GHz', '2 y 3 GHz', '500 MHz y 2 GHz', 'No tiene armónicos'], c: 1,
        e: 'Los armónicos de una señal están en los múltiplos enteros de su frecuencia: 2 × 1 GHz y 3 × 1 GHz.', s: '5.1.7' },
      { t: 'Si bajas la RBW de 30 kHz a 3 kHz, ¿qué le pasa al suelo de ruido que muestra el analizador?',
        o: ['Sube 10 dB', 'No cambia', 'Baja unos 10 dB', 'Baja 3 dB'], c: 2,
        e: 'El ruido que entra en el filtro es proporcional a su ancho: dividir la RBW entre 10 baja el suelo 10 dB. Un tono puro no cambia de nivel, así que se separa mejor del ruido (a cambio, el barrido es más lento).', s: '5.2.3.1' }
    ],

    // ---------- Nivel 2: leer el espectro ----------
    'emplazamiento-multibanda': [
      { t: '¿Cuál de estas portadoras está a la frecuencia más alta?',
        o: ['LTE 1800', 'UMTS 2100', 'LTE 2600', 'GSM 900'], c: 2,
        e: 'LTE 2600 (banda 7) está en 2655 MHz, por encima de UMTS 2100 (2112.6 MHz), LTE 1800 (1815 MHz) y GSM 900 (947.4 MHz).', s: '5.1.1' },
      { t: '¿A qué frecuencia está la portadora LTE 1800 del emplazamiento?', n: 1815, tol: 10, u: 'MHz',
        e: 'La portadora LTE de la banda 3 está centrada en 1815 MHz, con 18 MHz de ancho.', s: '5.2.6.1' },
      { t: 'Con un span de 2 GHz y RBW de 1 MHz, la portadora NB-IoT (180 kHz, -40 dBm) apenas se distingue de la LTE 800 de al lado. ¿Qué la haría visible?',
        o: ['Más span', 'Bajar el span alrededor de 810 MHz y la RBW', 'Subir el nivel de referencia', 'Activar Max Hold'], c: 1,
        e: 'Con 2 GHz de span cada punto de la traza abarca varios MHz. Centrando en 810.8 MHz con un span pequeño y una RBW estrecha, la NB-IoT se separa de la LTE 800 de la banda de al lado.', s: '5.2.1.5' }
    ],
    'ruido-fuente-conmutada': [
      { t: '¿Cada cuánto se repiten las rayas del peine de espurias?', n: 2.4, tol: 0.2, u: 'MHz',
        e: 'La fuente conmutada genera armónicos de su frecuencia de conmutación: rayas cada 2.4 MHz, cada vez más débiles al subir la frecuencia, sobre un suelo de ruido elevado.', s: '5.2.6.1' },
      { t: '¿Por qué conviene el preamplificador en esta medida?',
        o: ['Para no saturar el analizador', 'Porque las espurias están cerca del ruido propio del analizador y el preamplificador lo baja', 'Para medir más rápido', 'No sirve para nada aquí'], c: 1,
        e: 'Las espurias rondan -96 a -111 dBm. El preamplificador reduce el ruido propio del FSH4 y deja ver señales tan débiles; con señales fuertes, en cambio, puede saturar.', s: '5.2.2.6' }
    ],

    // ---------- Nivel 3: medidas del modo Spectrum ----------
    'gsm-tdma': [
      { t: '¿Cuánto dura cada ráfaga del móvil GSM?', n: 577, tol: 15, u: 'µs',
        e: 'Una ranura GSM dura 577 µs y la trama de 8 ranuras, 4.615 ms. El móvil solo transmite en su ranura.', s: '5.1.4' },
      { t: '¿Para qué sirve el disparo de vídeo (SWEEP › Trigger) en Zero Span?',
        o: ['Para que el barrido empiece cuando sube la ráfaga y quede quieta en pantalla', 'Para medir más deprisa', 'Para bajar el ruido', 'Para cambiar de frecuencia'], c: 0,
        e: 'Con Free Run el barrido empieza en cualquier momento y la ráfaga sale en una posición distinta cada vez. El disparo de vídeo arranca el barrido cuando la señal supera un nivel, así la ráfaga queda siempre en el mismo sitio.', s: '5.2.4.3' },
      { t: 'Si el móvil transmite en 1 de cada 8 ranuras, ¿cuántos dB por debajo de la potencia de la ráfaga queda su potencia media?', n: 9, tol: 0.5, u: 'dB',
        e: 'La potencia media es la de la ráfaga por el ciclo de trabajo, 1/8: 10·log(8) ≈ 9 dB menos. Por eso en señales TDMA se mide la potencia de la ráfaga (TDMA Power) y no la media.', s: '5.1.4' }
    ],
    'am-profundidad': [
      { t: '¿Qué profundidad de modulación tiene el transmisor?', n: 60, tol: 3, u: '%',
        e: 'El transmisor está modulado al 60 %. El FSH4 la calcula con la diferencia de nivel entre la portadora y las bandas laterales.', s: '5.1.8' },
      { t: '¿A qué distancia de la portadora están las bandas laterales?',
        o: ['±60 kHz', '±1 kHz', '±10.5 kHz', '±125 kHz'], c: 1,
        e: 'Las bandas laterales de una AM están a ± la frecuencia moduladora: el tono es de 1 kHz.', s: '5.1.8' },
      { t: 'Con m = 60 %, ¿cuántos dB por debajo de la portadora queda cada banda lateral?', n: 10.5, tol: 0.5, u: 'dB',
        e: 'Cada banda lateral tiene una amplitud m/2 de la portadora: 20·log(0.6/2) = 20·log(0.3) ≈ -10.5 dB.', s: '5.1.8' }
    ],
    'fm-pmr446': [
      { t: 'Según la regla de Carson, ¿qué ancho de banda ocupa la señal (Δf = 2.5 kHz, fm = 1 kHz)?', n: 7, tol: 0.3, u: 'kHz',
        e: 'Carson: B ≈ 2·(Δf + fm) = 2·(2.5 + 1) = 7 kHz. Ahí está casi toda la potencia de la señal FM.' },
      { t: '¿Por qué no se oye nada con AM Demodulation?',
        o: ['Porque el volumen está bajo', 'Porque la envolvente de una señal FM es constante', 'Porque la RBW es demasiado ancha', 'Porque el tono es de 1 kHz'], c: 1,
        e: 'En FM la información va en la frecuencia, no en la amplitud: la envolvente es constante y el demodulador AM no saca ningún tono. Con FM Demodulation sí se oye.', s: '5.2.6.8' },
      { t: '¿Qué pasa con la raya de la portadora si el índice de modulación es β = 2.405?',
        o: ['Se duplica', 'Desaparece', 'No cambia', 'Se desplaza 1 kHz'], c: 1,
        e: 'La amplitud de la portadora es J0(β), y J0 se anula en β ≈ 2.405: toda la potencia pasa a las bandas laterales.' }
    ],
    'bts-espurias': [
      { t: '¿A qué frecuencia está la espuria que supera el límite?', n: 1950, tol: 5, u: 'MHz',
        e: 'Es la fuga del oscilador local en 1950 MHz: -8 dBm en el conector de la estación, por encima del límite de -13 dBm de la categoría A.', s: '5.1.9' },
      { t: '¿Para qué se pone un Ref Offset de 30 dB?',
        o: ['Para proteger la entrada del analizador', 'Para que el FSH4 muestre los niveles en el conector de la estación, sumando la atenuación del acoplador', 'Para bajar el ruido', 'Para excluir la banda de la portadora'], c: 1,
        e: 'Entre la estación y el analizador hay un acoplador de 30 dB. Con Ref Offset = 30 dB los niveles se leen tal como son en el conector de la estación, que es donde se aplican los límites.', s: '5.2.2.4' },
      { t: '¿Por cuántos dB supera el límite la fuga del oscilador local?', n: 5, tol: 0.5, u: 'dB',
        e: '-8 dBm frente a un límite de -13 dBm: 5 dB por encima.', s: '5.1.9' }
    ],

    // ---------- Nivel 4: cables y analizador de redes ----------
    'latiguillo-bueno': [
      { t: '¿Qué longitud eléctrica tiene el latiguillo de 2 m (factor de velocidad 0.82)?', n: 2.44, tol: 0.05, u: 'm',
        e: 'La longitud eléctrica es la física dividida por el factor de velocidad: 2 m / 0.82 ≈ 2.44 m. Equivale a un retardo de unos 8.1 ns.', s: '9.5.1' },
      { t: 'Al subir la frecuencia, ¿cómo cambia la pérdida de inserción (S21) del latiguillo?',
        o: ['No cambia', 'Crece con la raíz de la frecuencia', 'Baja', 'Crece con el cuadrado de la frecuencia'], c: 1,
        e: 'En un coaxial la pérdida dominante es la del conductor (efecto pelicular), que crece con √f: unos 0.25 dB a 1 GHz y 0.4 dB a 3 GHz en este latiguillo.', s: '9.4' },
      { t: '¿Qué calibración hace falta para medir S21 con exactitud?',
        o: ['Ninguna', 'Normalize Reflection', 'Full 2-Port (o al menos Normalize Transmission)', 'Solo Open'], c: 2,
        e: 'S21 mide la transmisión entre los dos puertos: la calibración Full 2-Port corrige los errores de los dos puertos y del recorrido entre ellos.', s: '9.2' }
    ],
    'latiguillo-rg58': [
      { t: 'Con 0.66 dB/m a 1 GHz, ¿cuánto pierden los 5 m de RG-58 a 1 GHz (sin contar conectores)?', n: 3.3, tol: 0.3, u: 'dB',
        e: '0.66 dB/m × 5 m = 3.3 dB. Para un latiguillo es muchísimo: casi la mitad de la potencia.', s: '9.4' },
      { t: 'Si la frecuencia se multiplica por 4, ¿cuánto aumenta la pérdida del cable?',
        o: ['Se multiplica por 4', 'Se multiplica por 2', 'No cambia', 'Se multiplica por 16'], c: 1,
        e: 'La pérdida crece con √f: √4 = 2. Por eso un cable fino que vale a 400 MHz pierde demasiado a 1.6 GHz.', s: '9.4' }
    ],
    'latiguillo-aplastado': [
      { t: '¿A qué distancia del conector del puerto 1 está el aplastamiento?', n: 0.7, tol: 0.1, u: 'm',
        e: 'El golpe está a 0.7 m. En Distance to Fault, con el modelo de cable SCF12-50J, el pico sale en esa distancia.', s: '8.1.2' },
      { t: '¿Cómo se comporta eléctricamente el aplastamiento?',
        o: ['Como una resistencia en serie', 'Como un condensador en paralelo', 'Como una bobina en paralelo', 'Como un circuito abierto'], c: 1,
        e: 'Al acercar el vivo a la malla aumenta la capacidad en ese punto: un condensador en paralelo, que refleja más cuanto mayor es la frecuencia.', s: '8.1.2' },
      { t: 'Comparando S11 y S22 del latiguillo aplastado, ¿qué se observa?',
        o: ['S22 es mucho mejor', 'Tienen la misma magnitud, aunque distinta fase', 'S22 es mucho peor', 'S22 no se puede medir'], c: 1,
        e: 'Un latiguillo es recíproco y casi sin pérdidas: |S11| = |S22|. La fase sí cambia, porque el golpe no está en el centro.', s: '9.4' }
    ],
    'cable-agua': [
      { t: '¿A qué distancia está el conector con agua?', n: 22, tol: 1, u: 'm',
        e: 'El pico de reflexión fuerte (RL de unos 11 dB) sale a 22 m; el de 45 m es la antena.', s: '8.1.2' },
      { t: '¿Qué pasa si eliges un modelo de cable equivocado en Distance to Fault?',
        o: ['Nada', 'Las distancias salen mal, porque cada cable tiene su factor de velocidad', 'Solo cambia el color de la traza', 'Se pierde la calibración'], c: 1,
        e: 'El FSH4 convierte tiempo en distancia con el factor de velocidad del cable elegido: con otro modelo los picos se desplazan.', s: '8.2.1' },
      { t: '¿Por qué hay que calibrar con el span ya puesto?',
        o: ['Porque la calibración vale para el rango de frecuencias en que se hace', 'Para guardar la batería', 'No hace falta', 'Para elegir el cable'], c: 0,
        e: 'La calibración corrige los errores en las frecuencias del barrido; si después cambias el rango, deja de ser válida.', s: '8.1.6' }
    ],

    // ---------- Nivel 5: carta de Smith ----------
    'smith-patrones': [
      { t: '¿En qué punto de la carta de Smith queda el cortocircuito una vez calibrado?',
        o: ['En el centro', 'En el extremo derecho', 'En el extremo izquierdo', 'Arriba del todo'], c: 2,
        e: 'Un corto tiene Γ = -1: el extremo izquierdo del eje horizontal. El abierto (Γ = +1) va al derecho y la carga de 50 Ω (Γ = 0) al centro.', s: '9.5.1.1' },
      { t: '¿Qué coeficiente de reflexión Γ tiene una carga de 50 Ω en un sistema de 50 Ω?', n: 0, tol: 0.02, u: '',
        e: 'Γ = (Z - Z0) / (Z + Z0) = 0: no se refleja nada y el punto queda en el centro de la carta.', s: '9.5.1.1' }
    ],
    'smith-rl-serie': [
      { t: '¿Por qué mitad de la carta va la traza de 50 Ω + 10 nH?',
        o: ['Por la superior, porque la reactancia es inductiva', 'Por la inferior, porque es capacitiva', 'Por el eje horizontal', 'Por fuera del círculo'], c: 0,
        e: 'Una bobina tiene X = 2πfL > 0: la mitad superior. Como R = 50 Ω, la traza sigue el círculo r = 1.', s: '9.5.1.1' },
      { t: '¿Qué reactancia tiene la bobina de 10 nH a 1 GHz?', n: 62.8, tol: 2, u: 'Ω',
        e: 'X = 2πfL = 2π · 1·10⁹ · 10·10⁻⁹ ≈ 62.8 Ω.', s: '9.5.4' }
    ],
    'smith-rc-serie': [
      { t: '¿Qué reactancia tiene el condensador de 2 pF a 1 GHz?', n: -79.6, tol: 2, u: 'Ω',
        e: 'X = -1/(2πfC) = -1/(2π · 1·10⁹ · 2·10⁻¹²) ≈ -79.6 Ω.', s: '9.5.4' },
      { t: 'Al subir la frecuencia, ¿hacia dónde se mueve la traza?',
        o: ['Hacia el borde', 'Hacia el centro, porque la reactancia del condensador disminuye', 'Hacia el corto', 'No se mueve'], c: 1,
        e: 'La reactancia capacitiva baja con la frecuencia: la impedancia se acerca a 50 Ω y el punto, al centro de la carta.', s: '9.5.1.1' }
    ],
    'smith-rc-paralelo': [
      { t: '¿Qué conductancia tiene la carga de 100 Ω en paralelo con 1 pF?', n: 10, tol: 0.5, u: 'mS',
        e: 'G = 1/R = 1/100 Ω = 10 mS, sea cual sea la frecuencia. Normalizada a Y0 = 20 mS da g = 0.5.', s: '9.5.4' },
      { t: '¿Qué formato de marcador lee mejor una carga con elementos en paralelo?',
        o: ['R + jX', 'G + jB (admitancia)', 'VSWR', 'dB Mag'], c: 1,
        e: 'En paralelo las admitancias se suman: con G + jB la conductancia es fija y la susceptancia da directamente la capacidad.', s: '9.5.4' }
    ],
    'smith-antena': [
      { t: 'Con 42 Ω en resonancia, ¿qué ROE (VSWR) tiene la antena?', n: 1.19, tol: 0.03, u: '',
        e: 'Para una carga resistiva, ROE = Z0/R = 50/42 ≈ 1.19 (Γ ≈ 0.087, pérdida de retorno ≈ 21 dB).', s: '9.5.1' },
      { t: '¿Qué hace el latiguillo de 15 cm a la traza de la antena?',
        o: ['La agranda', 'La hace girar alrededor del centro', 'La lleva al corto', 'Nada'], c: 1,
        e: 'Una línea de 50 Ω no cambia el módulo de Γ, solo su fase: el bucle gira alrededor del centro, más cuanto mayor es la frecuencia.', s: '9.5.1.1' }
    ],
    'smith-cable-75': [
      { t: '¿Alrededor de qué impedancia gira la espiral?',
        o: ['50 Ω', '75 Ω', '100 Ω', '0 Ω'], c: 1,
        e: 'A lo largo de un cable de 75 Ω la impedancia gira alrededor de su impedancia característica, no del centro de la carta de 50 Ω. Con Ref Impedance en 75 Ω la espiral queda centrada.', s: '9.5.4' },
      { t: '¿Qué longitud de cable corresponde a una vuelta completa de la espiral?',
        o: ['Un cuarto de longitud de onda', 'Media longitud de onda', 'Una longitud de onda', 'Dos longitudes de onda'], c: 1,
        e: 'La impedancia se repite cada media longitud de onda: una vuelta completa en la carta.', s: '9.5.1.1' }
    ],
    'smith-tdt-75': [
      { t: 'Medida con referencia de 50 Ω, ¿qué ROE tiene una entrada de 75 Ω?', n: 1.5, tol: 0.05, u: '',
        e: 'ROE = 75/50 = 1.5. Parece desadaptada, pero en su instalación de 75 Ω está bien: hay que medir con la referencia correcta.', s: '9.5.4' },
      { t: '¿Qué hay que cambiar para ver la entrada como la ve la instalación?',
        o: ['La calibración', 'Ref Impedance a 75 Ω en el modo del marcador', 'El span', 'El nivel de referencia'], c: 1,
        e: 'MARKER › Marker Mode › Ref Impedance cambia la impedancia de referencia de la carta: con 75 Ω el punto queda cerca del centro.', s: '9.5.4' }
    ],
    'smith-filtro': [
      { t: 'Fuera de la banda de paso, ¿dónde va la traza del filtro?',
        o: ['Al centro', 'Al borde de la carta: el filtro refleja casi todo', 'Al punto de 75 Ω', 'Desaparece'], c: 1,
        e: 'Lo que el filtro no deja pasar lo refleja: |Γ| ≈ 1, el borde de la carta.', s: '9.5.1.1' },
      { t: '¿Qué pérdida de retorno tiene el filtro dentro de su banda de paso?', n: 20, tol: 2, u: 'dB',
        e: 'Dentro de la banda está adaptado, con unos 20 dB de pérdida de retorno: la traza pasa cerca del centro.', s: '9.5.1' }
    ],

    // ---------- Nivel 6: diagnóstico real ----------
    'tdt-amplificador': [
      { t: '¿Qué parte del espectro queda afectada por el ruido del amplificador de TDT?',
        o: ['El enlace descendente de LTE 800', 'El enlace ascendente de la banda 20 (832-862 MHz)', 'La banda de TDT', 'GSM 900'], c: 1,
        e: 'El amplificador radia ruido entre 810 y 870 MHz, que levanta el suelo del UL de la banda 20: la estación oye peor a los móviles.', s: '7.1' },
      { t: '¿Cuántos dB sube aproximadamente el suelo de ruido en la banda afectada?', n: 20, tol: 5, u: 'dB',
        e: 'El suelo de 832-862 MHz queda unos 20 dB por encima de lo normal. Apagando la señal del ruido en el generador se ve la diferencia.', s: '7.1' },
      { t: '¿Cuál es la solución habitual?',
        o: ['Subir la potencia de la estación', 'Poner un filtro LTE en el amplificador de TDT', 'Cambiar el cable de la estación', 'Apagar la LTE 800'], c: 1,
        e: 'Los amplificadores de antena colectiva deben llevar un filtro que corte por encima de 790 MHz (filtro LTE) para no saturarse ni radiar en las bandas móviles.' }
    ],
    'repetidor-ilegal-900': [
      { t: '¿Qué herramienta muestra mejor que la oscilación se desplaza en frecuencia?',
        o: ['Un marcador fijo', 'El espectrograma del Interference Analyzer', 'Channel Power', 'Zero Span'], c: 1,
        e: 'El espectrograma dibuja la frecuencia en el tiempo: una portadora que se mueve deja un trazo inclinado o en zigzag.', s: '5.1.11' },
      { t: '¿En qué banda cae la interferencia?',
        o: ['UL GSM 900 (880-915 MHz)', 'DL GSM 900 (925-960 MHz)', 'LTE 800', 'UMTS 2100'], c: 0,
        e: 'La oscilación y el ruido del repetidor están en el enlace ascendente de GSM 900, donde la estación escucha a los móviles.', s: '7.1' }
    ],
    'inhibidor': [
      { t: '¿Qué caracteriza a la interferencia del inhibidor?',
        o: ['Un tono fijo', 'Bloques de ruido intermitentes en los enlaces descendentes de 900, 1800 y 2100 MHz', 'Un peine de rayas', 'Una portadora que se mueve'], c: 1,
        e: 'El inhibidor emite ruido en los DL de varias bandas a ratos: en el espectrograma se ven bloques periódicos.', s: '5.1.11' },
      { t: '¿Qué ocurre en DigMod WCDMA cuando el inhibidor emite?',
        o: ['Sube la potencia', 'Se pierde la sincronización (Sync Not Found)', 'Nada', 'Mejora el EVM'], c: 1,
        e: 'El ruido del inhibidor tapa la portadora UMTS y el analizador, como los móviles, pierde la sincronización.', s: '11.2' }
    ],
    'tdt-canal48-lte700': [
      { t: '¿Qué canal de TDT está más cerca del UL de la banda 28?',
        o: ['Canal 45', 'Canal 47', 'Canal 48 (686-694 MHz)', 'Canal 60'], c: 2,
        e: 'Tras el segundo dividendo digital la TDT acaba en el canal 48 (686-694 MHz), a solo 9 MHz del inicio del UL de la banda 28 en 703 MHz.' },
      { t: '¿A qué frecuencia empieza el enlace ascendente de la banda 28?', n: 703, tol: 1, u: 'MHz',
        e: 'El UL de la banda 28 va de 703 a 733 MHz; las emisiones fuera de banda del múltiplex del canal 48 llegan a su borde inferior.' }
    ],
    'srd-868': [
      { t: '¿En qué frecuencia están las ráfagas del transmisor SRD?', n: 868.3, tol: 0.5, u: 'MHz',
        e: 'Las ráfagas están en 868.3 MHz, en la banda de corto alcance de 863-870 MHz.', s: '7.1' },
      { t: '¿Qué parte llega al UL de la banda 20?',
        o: ['La ráfaga principal', 'Las espurias de conmutación, entre 852 y 862 MHz', 'La telemetría LoRa', 'Nada'], c: 1,
        e: 'La ráfaga está fuera de la banda móvil, pero su ruido de conmutación se extiende hacia abajo y entra en el borde superior del UL (hasta 862 MHz).', s: '7.1' }
    ],
    'fwa-3500': [
      { t: '¿A qué frecuencia está el radioenlace FWA que interfiere?', n: 3470, tol: 5, u: 'MHz',
        e: 'La portadora estrecha del radioenlace antiguo está en 3.47 GHz, dentro de la portadora 5G NR de 3.45 a 3.55 GHz.', s: '5.2.6.1' },
      { t: '¿Cómo se distingue el radioenlace dentro de la portadora NR?',
        o: ['Es más ancho que la NR', 'Sobresale como una portadora estrecha y estable', 'No se puede ver', 'Solo en Zero Span'], c: 1,
        e: 'Con un span de 150 MHz y RBW de 300 kHz la portadora de unos 3.5 MHz sobresale por encima del nivel plano de la NR.' }
    ],
    'pim-900': [
      { t: 'Con portadoras en 935.4 y 959.6 MHz, ¿dónde cae el producto de 3.er orden 2·f1 - f2?', n: 911.2, tol: 0.5, u: 'MHz',
        e: '2 × 935.4 - 959.6 = 911.2 MHz, dentro del UL de GSM 900.' },
      { t: 'Si subes 1 dB la potencia de las portadoras, ¿cuánto sube el producto IM3?', n: 3, tol: 0.2, u: 'dB',
        e: 'Un producto de 3.er orden crece 3 dB por cada dB de las señales que lo generan: es la forma de reconocer una intermodulación.' },
      { t: '¿Qué pasa con la PIM si apagas una de las dos portadoras?',
        o: ['Se duplica', 'Desaparece', 'No cambia', 'Se mueve de frecuencia'], c: 1,
        e: 'La intermodulación necesita las dos portadoras: con una sola no hay producto 2·f1 - f2.' }
    ],
    'cable-danado': [
      { t: '¿Cuántos fallos aparecen en Distance to Fault?', n: 3, tol: 0, u: '',
        e: 'Tres picos: el latiguillo doblado a 1.6 m, el cable aplastado a 18 m y la antena dañada a 30 m.', s: '8.1.2' },
      { t: '¿A qué distancia está el cable aplastado por la abrazadera?', n: 18, tol: 1, u: 'm',
        e: 'El aplastamiento está a 18 m.', s: '8.1.2' },
      { t: 'La antena tiene VSWR 2.3. ¿Qué pérdida de retorno es?', n: 8.1, tol: 0.4, u: 'dB',
        e: 'Γ = (2.3 - 1)/(2.3 + 1) ≈ 0.39; RL = -20·log(0.39) ≈ 8.1 dB. Muy mala: lo habitual es exigir más de 14 dB (VSWR < 1.5).', s: '8.1.5' }
    ],

    // ---------- Nivel 7: retos ----------
    'smith-red-l': [
      { t: '¿Por qué círculo de la carta mueve el punto la bobina en serie?',
        o: ['Por uno de resistencia constante', 'Por uno de conductancia constante', 'Por el borde', 'En línea recta'], c: 0,
        e: 'Un elemento en serie solo cambia la reactancia: el punto se mueve sobre un círculo de resistencia constante. El condensador en paralelo cambia la susceptancia: círculo de conductancia constante.', s: '9.5.1.1' },
      { t: '¿Qué ROE máxima indica que la carga ya está adaptada en 1 GHz?', n: 1.1, tol: 0.05, u: '',
        e: 'El reto se da por resuelto cuando la ROE en 1 GHz baja de 1.1 (pérdida de retorno de más de 26 dB).' }
    ],
    'smith-adaptador': [
      { t: '¿Qué longitud eléctrica tiene el adaptador de 3 cm con factor de velocidad 0.7?', n: 42.9, tol: 0.5, u: 'mm',
        e: '30 mm / 0.7 ≈ 42.9 mm. Es el valor que hay que poner en Offset Length para trasladar el plano de calibración.', s: '9.2' },
      { t: '¿En qué sentido gira la traza por el adaptador?',
        o: ['Antihorario', 'Horario, más cuanto mayor es la frecuencia', 'No gira', 'Depende de la carga'], c: 1,
        e: 'Alejarse de la carga a lo largo de una línea hace girar Γ en sentido horario, y el ángulo crece con la frecuencia: un punto se convierte en un arco.', s: '9.5.1.1' }
    ]
  };

  function preguntas(idEscenario) {
    return (PREGUNTAS[idEscenario] || []).map((p, i) => Object.assign({ indice: i, tipo: Array.isArray(p.o) ? 'opciones' : 'numero' }, p));
  }

  // Número escrito por el alumno: admite coma decimal, signo y espacios
  function leerNumero(texto) {
    const t = String(texto == null ? '' : texto).trim().replace(/\s+/g, '').replace(',', '.').replace(/^\+/, '');
    if (!/^-?\d*\.?\d+(e-?\d+)?$/i.test(t)) return null;
    const v = Number(t);
    return Number.isFinite(v) ? v : null;
  }

  // Corrige una respuesta: índice de opción o texto con un número
  function corregir(idEscenario, indice, respuesta) {
    const p = (PREGUNTAS[idEscenario] || [])[indice];
    if (!p) return null;
    if (Array.isArray(p.o)) {
      const r = Number(respuesta);
      return { valida: Number.isInteger(r) && r >= 0 && r < p.o.length, correcta: r === p.c };
    }
    const v = leerNumero(respuesta);
    if (v === null) return { valida: false, correcta: false };
    const correcta = Math.abs(v - p.n) <= p.tol + 1e-9;
    return { valida: true, correcta, valor: v };
  }

  function respuestaCorrecta(idEscenario, indice) {
    const p = (PREGUNTAS[idEscenario] || [])[indice];
    if (!p) return '';
    if (Array.isArray(p.o)) return p.o[p.c];
    return `${String(p.n).replace('.', ',')}${p.u ? ` ${p.u}` : ''}`;
  }

  global.FSH4Preguntas = { PREGUNTAS, preguntas, corregir, respuestaCorrecta, leerNumero };
})(window);
