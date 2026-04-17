FROM eclipse-temurin:21-jre-alpine

RUN apk add --no-cache wget

WORKDIR /app

RUN wget -q https://repo1.maven.org/maven2/com/graphhopper/graphhopper-web/8.0/graphhopper-web-8.0.jar \
    -O graphhopper.jar

COPY config.yml /app/config.yml

EXPOSE 8989

ENTRYPOINT ["java", "-jar", "graphhopper.jar", "server", "/app/config.yml"]
